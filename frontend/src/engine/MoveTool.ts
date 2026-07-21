/**
 * MoveTool: SketchUp-style move.
 * - Reads selected edge/vertex ids from SelectTool
 * - Click+drag on selected geometry → translates all selected vertices
 * - Axis constraint (arrow keys / Shift-lock) during drag
 * - Escape cancels and reverts
 */

import { Vector3, Plane, Ray, Triangle } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { GeometryRenderer } from './GeometryRenderer';
import { SelectionHighlight, type HighlightEdge } from './SelectionHighlight';
import { checkAxisSnap, type AxisSnapResult, type AxisLock } from './AxisConstraint';
import type { CameraRef } from './inference';

const _dragPlane = new Plane();
const _hitPoint = new Vector3();
const _dragStart = new Vector3();
const _delta = new Vector3();
const _axisResult: AxisSnapResult = { snappedPoint: new Vector3(), color: null };
const _camDir = new Vector3();

export class MoveTool implements Tool {
  readonly name = 'move';

  private _dragging = false;
  private _axisLock: AxisLock = null;
  private _shiftLock: AxisLock = null;
  private _lastDetectedAxis: AxisLock = null;

  // Snapshot of vertex positions at drag start (for revert on Escape)
  private _originalPositions: Map<number, { x: number; y: number; z: number }> = new Map();
  // Vertices being moved (union of all selected edge endpoints)
  private _movingVertexIds: Set<number> = new Set();

  private _onVcbUpdate: ((text: string) => void) | null = null;

  constructor(
    private graph: TopologyGraph,
    private geoRenderer: GeometryRenderer,
    private highlight: SelectionHighlight,
    private getSelectedEdgeIds: () => Set<number>,
    private getSelectedFaceIds: () => Set<number>,
    private cameraRef: CameraRef,
  ) {}

  public onVcbUpdate(cb: (text: string) => void): void { this._onVcbUpdate = cb; }

  public onDeactivate(): void {
    if (this._dragging) this._revert();
    this._dragging = false;
    this._axisLock = null;
    this._shiftLock = null;
    this._lastDetectedAxis = null;
    this._movingVertexIds.clear();
    this._originalPositions.clear();
    this._onVcbUpdate?.('');
  }

  public onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;
    if (this._dragging) return;

    // Collect vertices from selected edges + faces
    this._movingVertexIds.clear();
    for (const eid of this.getSelectedEdgeIds()) {
      const edge = this.graph.getAllEdges().find(e => e.id === eid);
      if (edge) { this._movingVertexIds.add(edge.vertexA); this._movingVertexIds.add(edge.vertexB); }
    }
    for (const fid of this.getSelectedFaceIds()) {
      const face = this.graph.getFace(fid);
      if (face) {
        for (const eid of face.edgeIds) {
          const edge = this.graph.getAllEdges().find(e => e.id === eid);
          if (edge) { this._movingVertexIds.add(edge.vertexA); this._movingVertexIds.add(edge.vertexB); }
        }
      }
    }
    if (this._movingVertexIds.size === 0) return;

    // Snapshot original positions
    this._originalPositions.clear();
    for (const vid of this._movingVertexIds) {
      const v = this.graph.getVertex(vid);
      if (v) this._originalPositions.set(vid, { x: v.x, y: v.y, z: v.z });
    }

    // Drag plane: camera-facing through centroid of moving vertices
    const centroid = this._centroid();
    _camDir.copy(this.cameraRef.current.position).sub(centroid).normalize();
    _dragPlane.setFromNormalAndCoplanarPoint(_camDir, centroid);

    if (!ctx.ray.intersectPlane(_dragPlane, _dragStart)) return;
    this._dragging = true;
  }

  public onMouseMove(ctx: ViewportEventContext): void {
    if (!this._dragging) return;
    if (!ctx.ray.intersectPlane(_dragPlane, _hitPoint)) return;

    _delta.subVectors(_hitPoint, _dragStart);

    // Axis constraint
    const effectiveLock = this._axisLock ?? this._shiftLock;
    const origin = new Vector3();
    checkAxisSnap(origin, _delta, _axisResult, null, effectiveLock);

    if (_axisResult.color !== null) {
      if (_axisResult.color === 0xff3b30) this._lastDetectedAxis = 'x';
      else if (_axisResult.color === 0x34c759) this._lastDetectedAxis = 'y';
      else if (_axisResult.color === 0x007aff) this._lastDetectedAxis = 'z';
      _delta.copy(_axisResult.snappedPoint); // snappedPoint = constrained delta from origin
    } else {
      this._lastDetectedAxis = null;
    }

    // Apply delta to all moving vertices from their original positions
    for (const vid of this._movingVertexIds) {
      const orig = this._originalPositions.get(vid);
      if (!orig) continue;
      const v = this.graph.getVertex(vid);
      if (!v) continue;
      v.x = orig.x + _delta.x;
      v.y = orig.y + _delta.y;
      v.z = orig.z + _delta.z;
      // Update position index
      (this.graph as any).positionIndex?.delete?.((this.graph as any).posKey?.(orig.x, orig.y, orig.z));
    }

    this.geoRenderer.markDirty();
    this._onVcbUpdate?.(_delta.length().toFixed(2));
  }

  public onMouseUp(_ctx: ViewportEventContext): void {
    if (!this._dragging) return;
    this._dragging = false;
    this._movingVertexIds.clear();
    this._originalPositions.clear();
    this._onVcbUpdate?.('');
  }

  public onKeyDown(ctx: ViewportEventContext): void {
    const e = ctx.originalEvent as KeyboardEvent;
    if (e.key === 'Escape') { this._revert(); this._dragging = false; return; }
    if (e.key === 'Shift' && !this._axisLock && this._lastDetectedAxis) {
      this._shiftLock = this._lastDetectedAxis; return;
    }
    switch (e.key) {
      case 'ArrowRight': this._axisLock = this._axisLock === 'x' ? null : 'x'; this._shiftLock = null; break;
      case 'ArrowLeft':  this._axisLock = this._axisLock === 'y' ? null : 'y'; this._shiftLock = null; break;
      case 'ArrowUp':    this._axisLock = this._axisLock === 'z' ? null : 'z'; this._shiftLock = null; break;
      case 'ArrowDown':  this._axisLock = null; this._shiftLock = null; break;
    }
  }

  public onKeyUp(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as KeyboardEvent).key === 'Shift') this._shiftLock = null;
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private _centroid(): Vector3 {
    const c = new Vector3();
    let count = 0;
    for (const vid of this._movingVertexIds) {
      const v = this.graph.getVertex(vid);
      if (v) { c.x += v.x; c.y += v.y; c.z += v.z; count++; }
    }
    if (count > 0) c.divideScalar(count);
    return c;
  }

  private _revert(): void {
    for (const [vid, orig] of this._originalPositions) {
      const v = this.graph.getVertex(vid);
      if (v) { v.x = orig.x; v.y = orig.y; v.z = orig.z; }
    }
    this.geoRenderer.markDirty();
    this._movingVertexIds.clear();
    this._originalPositions.clear();
  }
}

/**
 * SelectTool: SketchUp-style selection.
 * - Hover → highlights nearest edge or face (blue)
 * - Click edge → selects it
 * - Click face → selects it
 * - Double-click face → selects face + all bounding edges
 * - Shift+click → add/remove from selection
 * - Click empty → deselect all
 * - Drag left→right → enclosing window (solid box, both endpoints inside)
 * - Drag right→left → crossing window (dashed box, any endpoint inside)
 * - Escape → deselect all
 */

import { Vector3, Ray, Triangle, Plane, Vector2 } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { GeometryRenderer } from './GeometryRenderer';
import { SelectionHighlight, type HighlightEdge, type HighlightFace } from './SelectionHighlight';
import type { CameraRef } from './inference';

const _tri = new Triangle();
const _hit = new Vector3();
const _projected = new Vector3();
const _screenPos = new Vector2();
const _dragPlane = new Plane();
const _dragHit = new Vector3();
const _dragStart = new Vector3();
const _delta = new Vector3();
const _camDir = new Vector3();

const EDGE_PIXEL_RADIUS = 8;
const DRAG_THRESHOLD = 4; // pixels before drag starts

export interface WindowRect {
  x: number; y: number; w: number; h: number;
  mode: 'enclosing' | 'crossing';
}

type WindowRectListener = (rect: WindowRect | null) => void;

export class SelectTool implements Tool {
  readonly name = 'select';

  private _selectedEdgeIds: Set<number> = new Set();
  private _selectedFaceIds: Set<number> = new Set();
  private _hoverEdgeId: number | null = null;
  private _hoverFaceId: number | null = null;
  private _lastClickTime = 0;

  // Window drag state
  private _dragStartX = 0;
  private _dragStartY = 0;
  private _dragging = false;
  private _windowListeners: Set<WindowRectListener> = new Set();

  // Inline move drag state
  private _moveDragging = false;
  private _moveOriginalPositions: Map<number, { x: number; y: number; z: number }> = new Map();
  private _moveVertexIds: Set<number> = new Set();

  constructor(
    private graph: TopologyGraph,
    private highlight: SelectionHighlight,
    private cameraRef: CameraRef,
    private canvasWidth: () => number,
    private canvasHeight: () => number,
    private geoRenderer?: GeometryRenderer,
  ) {}

  public getSelectedEdgeIds(): Set<number> { return this._selectedEdgeIds; }
  public getSelectedFaceIds(): Set<number> { return this._selectedFaceIds; }

  public selectAll(): void {
    this._selectedEdgeIds.clear();
    this._selectedFaceIds.clear();
    for (const edge of this.graph.getAllEdges()) this._selectedEdgeIds.add(edge.id);
    for (const face of this.graph.getAllFaces()) this._selectedFaceIds.add(face.id);
    this._syncHighlight();
  }
  public onWindowRect(cb: WindowRectListener): () => void {
    this._windowListeners.add(cb);
    return () => this._windowListeners.delete(cb);
  }

  private _emitWindow(rect: WindowRect | null): void {
    this._windowListeners.forEach(fn => fn(rect));
  }

  onDeactivate(): void {
    if (this._moveDragging) this._revertMove();
    this._selectedEdgeIds.clear();
    this._selectedFaceIds.clear();
    this._hoverEdgeId = null;
    this._hoverFaceId = null;
    this._dragging = false;
    this._moveDragging = false;
    this._emitWindow(null);
    this.highlight.clearHover();
    this.highlight.clearSelection();
  }

  onMouseMove(ctx: ViewportEventContext): void {
    const cursorX = (ctx.ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ctx.ndc.y * 0.5 + 0.5) * this.canvasHeight();

    if (this._moveDragging) {
      if (!ctx.ray.intersectPlane(_dragPlane, _dragHit)) return;
      _delta.subVectors(_dragHit, _dragStart);
      for (const vid of this._moveVertexIds) {
        const orig = this._moveOriginalPositions.get(vid);
        const v = this.graph.getVertex(vid);
        if (!orig || !v) continue;
        v.x = orig.x + _delta.x;
        v.y = orig.y + _delta.y;
        v.z = orig.z + _delta.z;
      }
      this.geoRenderer?.markDirty();
      this._syncHighlight();
      return;
    }

    if (this._dragging) {
      const x = Math.min(this._dragStartX, cursorX);
      const y = Math.min(this._dragStartY, cursorY);
      const w = Math.abs(cursorX - this._dragStartX);
      const h = Math.abs(cursorY - this._dragStartY);
      const mode = cursorX >= this._dragStartX ? 'enclosing' : 'crossing';
      this._emitWindow({ x, y, w, h, mode });
      return;
    }

    // Hover: edge takes priority over face
    const edgeId = this._nearestEdge(ctx.ray, cursorX, cursorY);
    if (edgeId !== null) {
      this._hoverEdgeId = edgeId;
      this._hoverFaceId = null;
      this.highlight.setHoverEdge(this._edgeHighlight(edgeId));
      this.highlight.setHoverFace(null);
      return;
    }

    const faceId = this._raycastFace(ctx.ray);
    if (faceId !== null) {
      this._hoverFaceId = faceId;
      this._hoverEdgeId = null;
      this.highlight.setHoverFace(this._faceHighlight(faceId));
      this.highlight.setHoverEdge(null);
      return;
    }

    this._hoverEdgeId = null;
    this._hoverFaceId = null;
    this.highlight.clearHover();
  }

  onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;

    const cursorX = (ctx.ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ctx.ndc.y * 0.5 + 0.5) * this.canvasHeight();
    const shift = ctx.shiftKey;
    const now = Date.now();
    const doubleClick = now - this._lastClickTime < 300;
    this._lastClickTime = now;

    // If hovering already-selected geometry → start inline move drag
    const hoverIsSelected =
      (this._hoverEdgeId !== null && this._selectedEdgeIds.has(this._hoverEdgeId)) ||
      (this._hoverFaceId !== null && this._selectedFaceIds.has(this._hoverFaceId));
    if (hoverIsSelected && !shift && !doubleClick) {
      this._startMoveDrag(ctx);
      return;
    }

    // Double-click face → select face + bounding edges
    if (doubleClick && this._hoverFaceId !== null) {
      const face = this.graph.getFace(this._hoverFaceId);
      if (face) {
        if (!shift) { this._selectedEdgeIds.clear(); this._selectedFaceIds.clear(); }
        this._selectedFaceIds.add(this._hoverFaceId);
        for (const eid of face.edgeIds) this._selectedEdgeIds.add(eid);
        this._syncHighlight();
        return;
      }
    }

    if (this._hoverEdgeId !== null) {
      if (!shift) { this._selectedEdgeIds.clear(); this._selectedFaceIds.clear(); }
      if (shift && this._selectedEdgeIds.has(this._hoverEdgeId)) {
        this._selectedEdgeIds.delete(this._hoverEdgeId);
      } else {
        this._selectedEdgeIds.add(this._hoverEdgeId);
      }
      this._syncHighlight();
      return;
    }

    if (this._hoverFaceId !== null) {
      if (!shift) { this._selectedEdgeIds.clear(); this._selectedFaceIds.clear(); }
      if (shift && this._selectedFaceIds.has(this._hoverFaceId)) {
        this._selectedFaceIds.delete(this._hoverFaceId);
      } else {
        this._selectedFaceIds.add(this._hoverFaceId);
      }
      this._syncHighlight();
      return;
    }

    // Click empty — start potential window drag
    if (!shift) { this._selectedEdgeIds.clear(); this._selectedFaceIds.clear(); this._syncHighlight(); }
    this._dragStartX = cursorX;
    this._dragStartY = cursorY;
    this._dragging = true;
  }

  onMouseUp(ctx: ViewportEventContext): void {
    if (this._moveDragging) {
      this._moveDragging = false;
      this._moveVertexIds.clear();
      this._moveOriginalPositions.clear();
      return;
    }
    if (!this._dragging) return;
    this._dragging = false;
    this._emitWindow(null);

    const cursorX = (ctx.ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ctx.ndc.y * 0.5 + 0.5) * this.canvasHeight();
    const dx = Math.abs(cursorX - this._dragStartX);
    const dy = Math.abs(cursorY - this._dragStartY);
    if (dx < DRAG_THRESHOLD && dy < DRAG_THRESHOLD) return; // was a click, not a drag

    const crossing = cursorX < this._dragStartX;
    const minX = Math.min(this._dragStartX, cursorX);
    const maxX = Math.max(this._dragStartX, cursorX);
    const minY = Math.min(this._dragStartY, cursorY);
    const maxY = Math.max(this._dragStartY, cursorY);

    const shift = ctx.shiftKey;
    if (!shift) { this._selectedEdgeIds.clear(); this._selectedFaceIds.clear(); }

    // Test edges
    for (const edge of this.graph.getAllEdges()) {
      const a = this.graph.getVertex(edge.vertexA);
      const b = this.graph.getVertex(edge.vertexB);
      if (!a || !b) continue;
      const sa = this._toScreen(a.x, a.y, a.z);
      const sb = this._toScreen(b.x, b.y, b.z);
      const aIn = sa.x >= minX && sa.x <= maxX && sa.y >= minY && sa.y <= maxY;
      const bIn = sb.x >= minX && sb.x <= maxX && sb.y >= minY && sb.y <= maxY;
      if (crossing ? (aIn || bIn) : (aIn && bIn)) {
        this._selectedEdgeIds.add(edge.id);
      }
    }

    // Test faces — centroid must be inside for enclosing; any tri vertex for crossing
    for (const face of this.graph.getAllFaces()) {
      const tris = face.triangulatedVertices;
      let hit = false;
      for (const v of tris) {
        const s = this._toScreen(v.x, v.y, v.z);
        const inside = s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY;
        if (crossing && inside) { hit = true; break; }
        if (!crossing && !inside) { hit = false; break; }
        if (!crossing) hit = true;
      }
      if (hit) this._selectedFaceIds.add(face.id);
    }

    this._syncHighlight();
  }

  onKeyDown(ctx: ViewportEventContext): void {
    const e = ctx.originalEvent as KeyboardEvent;
    if (e.key === 'Escape') {
      if (this._moveDragging) { this._revertMove(); this._moveDragging = false; return; }
      this._dragging = false;
      this._emitWindow(null);
      this._selectedEdgeIds.clear();
      this._selectedFaceIds.clear();
      this._syncHighlight();
    }
    if (e.key === 'Delete' || e.key === 'Backspace') this._deleteSelected();
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private _startMoveDrag(ctx: ViewportEventContext): void {
    this._moveVertexIds.clear();
    this._moveOriginalPositions.clear();
    for (const eid of this._selectedEdgeIds) {
      const edge = this.graph.getAllEdges().find(e => e.id === eid);
      if (edge) { this._moveVertexIds.add(edge.vertexA); this._moveVertexIds.add(edge.vertexB); }
    }
    for (const fid of this._selectedFaceIds) {
      const face = this.graph.getFace(fid);
      if (face) {
        for (const eid of face.edgeIds) {
          const edge = this.graph.getAllEdges().find(e => e.id === eid);
          if (edge) { this._moveVertexIds.add(edge.vertexA); this._moveVertexIds.add(edge.vertexB); }
        }
      }
    }
    if (this._moveVertexIds.size === 0) return;
    for (const vid of this._moveVertexIds) {
      const v = this.graph.getVertex(vid);
      if (v) this._moveOriginalPositions.set(vid, { x: v.x, y: v.y, z: v.z });
    }
    // Drag plane: camera-facing through centroid
    const c = new Vector3();
    let count = 0;
    for (const vid of this._moveVertexIds) {
      const v = this.graph.getVertex(vid);
      if (v) { c.x += v.x; c.y += v.y; c.z += v.z; count++; }
    }
    if (count > 0) c.divideScalar(count);
    _camDir.copy(this.cameraRef.current.position as any).sub(c).normalize();
    _dragPlane.setFromNormalAndCoplanarPoint(_camDir, c);
    if (!ctx.ray.intersectPlane(_dragPlane, _dragStart)) return;
    this._moveDragging = true;
  }

  private _revertMove(): void {
    for (const [vid, orig] of this._moveOriginalPositions) {
      const v = this.graph.getVertex(vid);
      if (v) { v.x = orig.x; v.y = orig.y; v.z = orig.z; }
    }
    this.geoRenderer?.markDirty();
    this._syncHighlight();
    this._moveVertexIds.clear();
    this._moveOriginalPositions.clear();
  }

  private _deleteSelected(): void {
    this.highlight.clearSelection();
    const edgeIds = [...this._selectedEdgeIds];
    const faceIds = [...this._selectedFaceIds];
    this._selectedEdgeIds.clear();
    this._selectedFaceIds.clear();
    this.highlight.clearHover();
    if (edgeIds.length > 0) this.graph.removeEdges(edgeIds);
    for (const fid of faceIds) this.graph.removeFace(fid);
    this.geoRenderer?.markDirty();
  }

  private _syncHighlight(): void {
    this.highlight.setSelectedEdges(
      [...this._selectedEdgeIds].map(id => this._edgeHighlight(id)).filter(Boolean) as HighlightEdge[]
    );
    this.highlight.setSelectedFaces(
      [...this._selectedFaceIds].map(id => this._faceHighlight(id)).filter(Boolean) as HighlightFace[]
    );
  }

  private _edgeHighlight(edgeId: number): HighlightEdge | null {
    const edge = this.graph.getAllEdges().find(e => e.id === edgeId);
    if (!edge) return null;
    const a = this.graph.getVertex(edge.vertexA);
    const b = this.graph.getVertex(edge.vertexB);
    if (!a || !b) return null;
    return { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z };
  }

  private _faceHighlight(faceId: number): HighlightFace | null {
    const face = this.graph.getFace(faceId);
    if (!face) return null;
    return { vertices: face.triangulatedVertices };
  }

  private _toScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    _projected.set(wx, wy, wz).project(this.cameraRef.current as any);
    return {
      x: (_projected.x * 0.5 + 0.5) * this.canvasWidth(),
      y: (-_projected.y * 0.5 + 0.5) * this.canvasHeight(),
    };
  }

  private _nearestEdge(ray: Ray, cursorX: number, cursorY: number): number | null {
    const edges = this.graph.getAllEdges();
    let bestDist = EDGE_PIXEL_RADIUS;
    let bestId: number | null = null;

    for (const edge of edges) {
      const a = this.graph.getVertex(edge.vertexA);
      const b = this.graph.getVertex(edge.vertexB);
      if (!a || !b) continue;
      const sa = this._toScreen(a.x, a.y, a.z);
      const sb = this._toScreen(b.x, b.y, b.z);
      const dx = sb.x - sa.x, dy = sb.y - sa.y;
      const lenSq = dx * dx + dy * dy;
      let t = 0;
      if (lenSq > 0) t = Math.max(0, Math.min(1, ((cursorX - sa.x) * dx + (cursorY - sa.y) * dy) / lenSq));
      const cx = sa.x + t * dx - cursorX;
      const cy = sa.y + t * dy - cursorY;
      const dist = Math.sqrt(cx * cx + cy * cy);
      if (dist < bestDist) { bestDist = dist; bestId = edge.id; }
    }
    return bestId;
  }

  private _raycastFace(ray: Ray): number | null {
    const faces = this.graph.getAllFaces();
    let bestDist = Infinity;
    let bestId: number | null = null;
    for (const face of faces) {
      const tris = face.triangulatedVertices;
      for (let i = 0; i < tris.length; i += 3) {
        _tri.a.set(tris[i].x, tris[i].y, tris[i].z);
        _tri.b.set(tris[i+1].x, tris[i+1].y, tris[i+1].z);
        _tri.c.set(tris[i+2].x, tris[i+2].y, tris[i+2].z);
        const hit = ray.intersectTriangle(_tri.a, _tri.b, _tri.c, false, _hit);
        if (hit) {
          const dist = _hit.distanceTo(ray.origin);
          if (dist < bestDist) { bestDist = dist; bestId = face.id; }
        }
      }
    }
    return bestId;
  }
}


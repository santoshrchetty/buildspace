/**
 * EraseTool: SketchUp-style eraser.
 * - Hover → highlights nearest edge (blue)
 * - Click → deletes that edge (dependent faces auto-removed)
 * - Drag → erases all edges touched during stroke
 * Vertices are auto-removed when they become orphaned.
 */

import { Ray, Triangle, Vector2, Vector3 } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { GeometryRenderer } from './GeometryRenderer';
import { SelectionHighlight } from './SelectionHighlight';
import type { CameraRef } from './inference';

const _tri = new Triangle();
const _hit = new Vector3();
const _projected = new Vector3();

const EDGE_PIXEL_RADIUS = 8;

export class EraseTool implements Tool {
  readonly name = 'erase';

  private _hoverEdgeId: number | null = null;
  private _dragging = false;
  private _erasedInStroke: Set<number> = new Set();

  constructor(
    private graph: TopologyGraph,
    private geoRenderer: GeometryRenderer,
    private highlight: SelectionHighlight,
    private cameraRef: CameraRef,
    private canvasWidth: () => number,
    private canvasHeight: () => number,
  ) {}

  onDeactivate(): void {
    this._hoverEdgeId = null;
    this._dragging = false;
    this._erasedInStroke.clear();
    this.highlight.clearHover();
  }

  onMouseMove(ctx: ViewportEventContext): void {
    const cursorX = (ctx.ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ctx.ndc.y * 0.5 + 0.5) * this.canvasHeight();

    const edgeId = this._nearestEdge(cursorX, cursorY);
    this._hoverEdgeId = edgeId;

    if (edgeId !== null) {
      const edge = this.graph.getAllEdges().find(e => e.id === edgeId);
      if (edge) {
        const a = this.graph.getVertex(edge.vertexA)!;
        const b = this.graph.getVertex(edge.vertexB)!;
        this.highlight.setHoverEdge({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z });
      }
    } else {
      this.highlight.clearHover();
    }

    // Drag-stroke erase
    if (this._dragging && edgeId !== null && !this._erasedInStroke.has(edgeId)) {
      this._erasedInStroke.add(edgeId);
      this.graph.removeEdge(edgeId);
      this.geoRenderer.markDirty();
      this.highlight.clearHover();
      this._hoverEdgeId = null;
    }
  }

  onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;
    this._dragging = true;
    this._erasedInStroke.clear();

    if (this._hoverEdgeId !== null) {
      this._erasedInStroke.add(this._hoverEdgeId);
      this.graph.removeEdge(this._hoverEdgeId);
      this.geoRenderer.markDirty();
      this.highlight.clearHover();
      this._hoverEdgeId = null;
    }
  }

  onMouseUp(_ctx: ViewportEventContext): void {
    this._dragging = false;
    this._erasedInStroke.clear();
  }

  onKeyDown(ctx: ViewportEventContext): void {
    const e = ctx.originalEvent as KeyboardEvent;
    if (e.key === 'Escape') this.onDeactivate();
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private _toScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    _projected.set(wx, wy, wz).project(this.cameraRef.current as any);
    return {
      x: (_projected.x * 0.5 + 0.5) * this.canvasWidth(),
      y: (-_projected.y * 0.5 + 0.5) * this.canvasHeight(),
    };
  }

  private _nearestEdge(cursorX: number, cursorY: number): number | null {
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
      if (lenSq > 0) {
        t = Math.max(0, Math.min(1, ((cursorX - sa.x) * dx + (cursorY - sa.y) * dy) / lenSq));
      }
      const cx = sa.x + t * dx - cursorX;
      const cy = sa.y + t * dy - cursorY;
      const dist = Math.sqrt(cx * cx + cy * cy);

      if (dist < bestDist) { bestDist = dist; bestId = edge.id; }
    }
    return bestId;
  }
}

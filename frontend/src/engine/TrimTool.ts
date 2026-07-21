/**
 * TrimTool: SketchUp-style trim.
 * - Hover an edge → highlights the segment that would be cut (between intersections)
 * - Click → splits intersecting edges at crossing points, removes the hovered segment
 */

import { Vector3 } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { GeometryRenderer } from './GeometryRenderer';
import { SelectionHighlight } from './SelectionHighlight';
import type { CameraRef } from './inference';

const _projected = new Vector3();
const _pa = new Vector3();
const _pb = new Vector3();
const _pc = new Vector3();
const _pd = new Vector3();
const _r  = new Vector3();
const _s  = new Vector3();

const EDGE_PIXEL_RADIUS = 8;
const INTERSECT_TOL = 1e-4;

interface TrimSegment {
  edgeId: number;
  t0: number; // param along edge [0..1] — start of segment to remove
  t1: number; // param along edge [0..1] — end of segment to remove
}

export class TrimTool implements Tool {
  readonly name = 'trim';

  private _hoverSegment: TrimSegment | null = null;

  constructor(
    private graph: TopologyGraph,
    private geoRenderer: GeometryRenderer,
    private highlight: SelectionHighlight,
    private cameraRef: CameraRef,
    private canvasWidth: () => number,
    private canvasHeight: () => number,
  ) {}

  onDeactivate(): void {
    this._hoverSegment = null;
    this.highlight.clearHover();
  }

  onMouseMove(ctx: ViewportEventContext): void {
    const cx = (ctx.ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cy = (-ctx.ndc.y * 0.5 + 0.5) * this.canvasHeight();

    const result = this._findTrimSegment(cx, cy);
    this._hoverSegment = result;

    if (result) {
      const edge = this.graph.getAllEdges().find(e => e.id === result.edgeId);
      if (edge) {
        const a = this.graph.getVertex(edge.vertexA)!;
        const b = this.graph.getVertex(edge.vertexB)!;
        // Highlight just the segment to be trimmed
        const sx = a.x + (b.x - a.x) * result.t0;
        const sy = a.y + (b.y - a.y) * result.t0;
        const sz = a.z + (b.z - a.z) * result.t0;
        const ex = a.x + (b.x - a.x) * result.t1;
        const ey = a.y + (b.y - a.y) * result.t1;
        const ez = a.z + (b.z - a.z) * result.t1;
        this.highlight.setHoverEdge({ ax: sx, ay: sy, az: sz, bx: ex, by: ey, bz: ez });
      }
    } else {
      this.highlight.clearHover();
    }
  }

  onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;
    if (!this._hoverSegment) return;

    this._applyTrim(this._hoverSegment);
    this._hoverSegment = null;
    this.highlight.clearHover();
    this.geoRenderer.markDirty();
  }

  onMouseUp(_ctx: ViewportEventContext): void {}
  onKeyDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as KeyboardEvent).key === 'Escape') this.onDeactivate();
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  private _toScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    _projected.set(wx, wy, wz).project(this.cameraRef.current as any);
    return {
      x: (_projected.x * 0.5 + 0.5) * this.canvasWidth(),
      y: (-_projected.y * 0.5 + 0.5) * this.canvasHeight(),
    };
  }

  /**
   * For each edge, find all intersection t-params with other edges.
   * Then find which edge the cursor is nearest to, and which segment
   * (between consecutive intersection points) the cursor falls on.
   */
  private _findTrimSegment(cursorX: number, cursorY: number): TrimSegment | null {
    const edges = this.graph.getAllEdges();

    // Build intersection map: edgeId → sorted t-params where other edges cross it
    const intersections = new Map<number, number[]>();
    for (const e of edges) intersections.set(e.id, []);

    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        const ei = edges[i], ej = edges[j];
        const ai = this.graph.getVertex(ei.vertexA)!, bi = this.graph.getVertex(ei.vertexB)!;
        const aj = this.graph.getVertex(ej.vertexA)!, bj = this.graph.getVertex(ej.vertexB)!;

        const t = _segSegIntersect(ai, bi, aj, bj);
        if (t !== null) {
          intersections.get(ei.id)!.push(t[0]);
          intersections.get(ej.id)!.push(t[1]);
        }
      }
    }

    // Find nearest edge to cursor, then find which segment cursor is on
    let bestDist = EDGE_PIXEL_RADIUS;
    let bestResult: TrimSegment | null = null;

    for (const edge of edges) {
      const cuts = intersections.get(edge.id)!;
      if (cuts.length === 0) continue; // no intersections → nothing to trim

      const a = this.graph.getVertex(edge.vertexA)!;
      const b = this.graph.getVertex(edge.vertexB)!;
      const sa = this._toScreen(a.x, a.y, a.z);
      const sb = this._toScreen(b.x, b.y, b.z);

      const dx = sb.x - sa.x, dy = sb.y - sa.y;
      const lenSq = dx * dx + dy * dy;
      let t = 0;
      if (lenSq > 0) t = Math.max(0, Math.min(1, ((cursorX - sa.x) * dx + (cursorY - sa.y) * dy) / lenSq));

      const nearX = sa.x + t * dx - cursorX;
      const nearY = sa.y + t * dy - cursorY;
      const dist = Math.sqrt(nearX * nearX + nearY * nearY);
      if (dist >= bestDist) continue;

      // Find which segment [t0..t1] the cursor param t falls in
      const sorted = [0, ...cuts.filter(v => v > INTERSECT_TOL && v < 1 - INTERSECT_TOL), 1].sort((a, b) => a - b);
      let seg: [number, number] | null = null;
      for (let k = 0; k < sorted.length - 1; k++) {
        if (t >= sorted[k] - 0.01 && t <= sorted[k + 1] + 0.01) {
          seg = [sorted[k], sorted[k + 1]];
          break;
        }
      }
      if (!seg) continue;
      // Only trim interior segments (not the full edge with no real cut)
      if (seg[0] === 0 && seg[1] === 1) continue;

      bestDist = dist;
      bestResult = { edgeId: edge.id, t0: seg[0], t1: seg[1] };
    }

    return bestResult;
  }

  /**
   * Split the target edge at t0 and t1, remove the middle segment,
   * keep the outer segments as new edges.
   */
  private _applyTrim(seg: TrimSegment): void {
    const edge = this.graph.getAllEdges().find(e => e.id === seg.edgeId);
    if (!edge) return;

    const a = this.graph.getVertex(edge.vertexA)!;
    const b = this.graph.getVertex(edge.vertexB)!;

    // Compute split points
    const p0x = a.x + (b.x - a.x) * seg.t0, p0y = a.y + (b.y - a.y) * seg.t0, p0z = a.z + (b.z - a.z) * seg.t0;
    const p1x = a.x + (b.x - a.x) * seg.t1, p1y = a.y + (b.y - a.y) * seg.t1, p1z = a.z + (b.z - a.z) * seg.t1;

    // Remove original edge
    this.graph.removeEdge(seg.edgeId);

    // Add surviving segments (skip if degenerate)
    if (seg.t0 > INTERSECT_TOL) {
      const vStart = this.graph.addVertex(a.x, a.y, a.z);
      const vMid0  = this.graph.addVertex(p0x, p0y, p0z);
      this.graph.addEdge(vStart, vMid0);
    }
    if (seg.t1 < 1 - INTERSECT_TOL) {
      const vMid1 = this.graph.addVertex(p1x, p1y, p1z);
      const vEnd  = this.graph.addVertex(b.x, b.y, b.z);
      this.graph.addEdge(vMid1, vEnd);
    }
  }
}

// ─── Segment-segment closest point (3D skew lines) ──────────────────────────
// Returns [tAB, tCD] params if lines are within INTERSECT_TOL of each other,
// and both params are in [0,1]. Returns null otherwise.

function _segSegIntersect(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  c: { x: number; y: number; z: number },
  d: { x: number; y: number; z: number },
): [number, number] | null {
  _pa.set(a.x, a.y, a.z);
  _pb.set(b.x, b.y, b.z);
  _pc.set(c.x, c.y, c.z);
  _pd.set(d.x, d.y, d.z);

  _r.subVectors(_pb, _pa);
  _s.subVectors(_pd, _pc);

  const rDotR = _r.dot(_r);
  const sDotS = _s.dot(_s);
  if (rDotR < 1e-12 || sDotS < 1e-12) return null;

  const rDotS = _r.dot(_s);
  const denom = rDotR * sDotS - rDotS * rDotS;

  const w = _pa.clone().sub(_pc);
  const wDotR = w.dot(_r);
  const wDotS = w.dot(_s);

  let t: number, u: number;
  if (Math.abs(denom) < 1e-10) {
    // Parallel lines
    t = 0; u = wDotS / sDotS;
  } else {
    t = (rDotS * wDotS - sDotS * wDotR) / denom;
    u = (rDotR * wDotS - rDotS * wDotR) / denom;
  }

  t = Math.max(0, Math.min(1, t));
  u = Math.max(0, Math.min(1, u));

  // Check actual 3D distance at closest points
  const px = a.x + _r.x * t;
  const py = a.y + _r.y * t;
  const pz = a.z + _r.z * t;
  const qx = c.x + _s.x * u;
  const qy = c.y + _s.y * u;
  const qz = c.z + _s.z * u;

  const dx = px - qx, dy = py - qy, dz = pz - qz;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  if (dist > INTERSECT_TOL) return null;
  return [t, u];
}

/**
 * InferenceEngine: Zero-allocation snap targeting with edge direction extraction
 * for parallel inference constraints.
 *
 * Screen-space pixel radius means snap sensitivity is zoom-independent.
 * Snaps to: endpoints (green) and midpoints (green, with direction extraction).
 */

import { Vector3, Vector2, Ray } from 'three';
import { TopologyGraph } from './TopologyGraph';

export type SnapType = 'endpoint' | 'midpoint' | 'origin' | 'none';

export interface SnapResult {
  point: Vector3;
  type: SnapType;
  color: number | null;
  /** Direction of the edge associated with a midpoint snap (for parallel inference). */
  associatedDirection: Vector3 | null;
}

/** Stable camera reference that survives perspective↔ortho swaps. */
export interface CameraRef {
  get current(): { position: Vector3; projectionMatrix: any; matrixWorldInverse: any; readonly type: string } & {
    // Minimal camera interface for projection
    project?(point: Vector3): Vector3;
  };
}

const SNAP_PIXEL_RADIUS = 16;

// Pre-allocated scratch — zero GC in hot path
const _projected = new Vector3();
const _candidate = new Vector3();
const _vA = new Vector3();
const _vB = new Vector3();
const _screenPos = new Vector2();
const _mvp = { value: null as any };

export class InferenceEngine {
  constructor(
    private graph: TopologyGraph,
    private cameraRef: CameraRef,
    private canvasWidth: () => number,
    private canvasHeight: () => number
  ) {}

  private toScreen(worldPoint: Vector3): void {
    _projected.copy(worldPoint).project(this.cameraRef.current as any);
    _screenPos.x = (_projected.x * 0.5 + 0.5) * this.canvasWidth();
    _screenPos.y = (-_projected.y * 0.5 + 0.5) * this.canvasHeight();
  }

  /**
   * Snap from a ray (used by Viewport which provides NDC + Ray).
   * Converts NDC to screen pixels internally.
   */
  public snapFromRay(_ray: Ray, ndc: Vector2, outResult: SnapResult): void {
    const cursorX = (ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ndc.y * 0.5 + 0.5) * this.canvasHeight();
    this.snap(cursorX, cursorY, outResult);
  }

  /**
   * Core snap logic — finds nearest endpoint, midpoint, or origin within pixel radius.
   * Mutates outResult in place (zero allocation).
   */
  public snap(cursorX: number, cursorY: number, outResult: SnapResult): void {
    outResult.type = 'none';
    outResult.color = null;
    if (outResult.associatedDirection) outResult.associatedDirection.set(0, 0, 0);

    let bestDist = SNAP_PIXEL_RADIUS;
    let bestEdgeIdx = -1;

    // Origin — highest priority
    _candidate.set(0, 0, 0);
    this.toScreen(_candidate);
    const odx = _screenPos.x - cursorX;
    const ody = _screenPos.y - cursorY;
    const originDist = Math.sqrt(odx * odx + ody * ody);
    if (originDist < bestDist) {
      bestDist = originDist;
      outResult.type = 'origin';
      outResult.point.set(0, 0, 0);
      outResult.color = 0x22c55e; // green
    }

    // Endpoints
    const vertices = this.graph.getAllVertices();
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i];
      _candidate.set(v.x, v.y, v.z);
      this.toScreen(_candidate);
      const dx = _screenPos.x - cursorX;
      const dy = _screenPos.y - cursorY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < bestDist) {
        bestDist = dist;
        outResult.type = 'endpoint';
        outResult.point.copy(_candidate);
        outResult.color = 0x34c759;
        bestEdgeIdx = -1;
      }
    }

    // Midpoints — compete with endpoints by distance
    const edges = this.graph.getAllEdges();
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      const mid = this.graph.getEdgeMidpoint(edge.id);
      if (!mid) continue;

      _candidate.set(mid[0], mid[1], mid[2]);
      this.toScreen(_candidate);
      const dx = _screenPos.x - cursorX;
      const dy = _screenPos.y - cursorY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < bestDist) {
        bestDist = dist;
        outResult.type = 'midpoint';
        outResult.point.copy(_candidate);
        outResult.color = 0x30d158;
        bestEdgeIdx = i;
      }
    }

    // Extract edge direction if midpoint won — feeds into parallel inference
    if (outResult.type === 'midpoint' && bestEdgeIdx >= 0) {
      const edge = edges[bestEdgeIdx];
      const a = this.graph.getVertex(edge.vertexA)!;
      const b = this.graph.getVertex(edge.vertexB)!;
      _vA.set(a.x, a.y, a.z);
      _vB.set(b.x, b.y, b.z);
      if (!outResult.associatedDirection) outResult.associatedDirection = new Vector3();
      outResult.associatedDirection.subVectors(_vB, _vA).normalize();
    }
  }
}

/**
 * InferenceEngine: Zero-allocation snap targeting with edge direction extraction
 * for parallel inference constraints.
 *
 * Screen-space pixel radius means snap sensitivity is zoom-independent.
 * Snaps to: endpoints (green) and midpoints (green, with direction extraction).
 */

import { Vector3, Vector2, Ray } from 'three';
import { TopologyGraph } from './TopologyGraph';

// Axis directions for inference line projection
const INFERENCE_AXES = [
  new Vector3(1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, 0, 1),
];
const INFERENCE_AXIS_COLORS = [0xff3b30, 0x34c759, 0x007aff];

/** A single active inference ray: origin + direction + color */
export interface InferenceRay {
  origin: Vector3;
  direction: Vector3;
  color: number;
}

export type SnapType = 'endpoint' | 'midpoint' | 'origin' | 'inference' | 'none';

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
const INFERENCE_SNAP_PIXEL_RADIUS = 20;
const MAX_HOVER_POINTS = 3;
const DWELL_PIXEL_RADIUS = 8; // cursor must stay within this to count as dwell

// Pre-allocated scratch — zero GC in hot path
const _projected = new Vector3();
const _candidate = new Vector3();
const _vA = new Vector3();
const _vB = new Vector3();
const _screenPos = new Vector2();
const _mvp = { value: null as any };

// Pre-allocated for ray-ray intersection
const _cross = new Vector3();
const _diff = new Vector3();

export class InferenceEngine {
  private _hoverPoints: Array<{ point: Vector3; direction: Vector3 | null }> = [];

  constructor(
    private graph: TopologyGraph,
    private cameraRef: CameraRef,
    private canvasWidth: () => number,
    private canvasHeight: () => number
  ) {}

  public addHoverPoint(p: Vector3, direction?: Vector3 | null): void {
    for (const hp of this._hoverPoints) {
      if (hp.point.distanceToSquared(p) < 0.0001) return;
    }
    if (this._hoverPoints.length >= MAX_HOVER_POINTS) this._hoverPoints.shift();
    this._hoverPoints.push({ point: p.clone(), direction: direction ? direction.clone().normalize() : null });
  }

  public clearHoverPoints(): void {
    this._hoverPoints.length = 0;
  }

  public getHoverPointCount(): number {
    return this._hoverPoints.length;
  }

  /** Returns all active inference rays (3 global axes + optional edge direction per hover point). */
  public getInferenceRays(): InferenceRay[] {
    const rays: InferenceRay[] = [];
    for (const hp of this._hoverPoints) {
      for (let i = 0; i < INFERENCE_AXES.length; i++) {
        rays.push({ origin: hp.point, direction: INFERENCE_AXES[i], color: INFERENCE_AXIS_COLORS[i] });
      }
      if (hp.direction) {
        rays.push({ origin: hp.point, direction: hp.direction, color: 0xaf52de }); // magenta — edge direction
      }
    }
    return rays;
  }

  /**
   * Checks if cursor is near the intersection of any two active inference rays.
   * Uses closest-point-between-skew-lines formula.
   * Returns true and mutates outResult if a snap is found.
   */
  public snapInferenceIntersection(
    ndc: Vector2,
    outResult: SnapResult
  ): boolean {
    const cursorX = (ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ndc.y * 0.5 + 0.5) * this.canvasHeight();
    const rays = this.getInferenceRays();
    if (rays.length < 2) return false;

    let bestDist = INFERENCE_SNAP_PIXEL_RADIUS;
    let found = false;

    for (let i = 0; i < rays.length; i++) {
      for (let j = i + 1; j < rays.length; j++) {
        const r1 = rays[i];
        const r2 = rays[j];

        // Skip parallel rays (same direction)
        _cross.crossVectors(r1.direction, r2.direction);
        if (_cross.lengthSq() < 1e-8) continue;

        // Closest point between two skew lines:
        // r1: P = r1.origin + s * r1.direction
        // r2: Q = r2.origin + t * r2.direction
        // Solve for s using: (P-Q) · (d1×d2) = 0
        _diff.subVectors(r2.origin, r1.origin);
        const d1d2 = r1.direction.dot(r2.direction);
        const d1d1 = r1.direction.dot(r1.direction); // always 1 for unit vectors
        const d2d2 = r2.direction.dot(r2.direction); // always 1
        const d1diff = r1.direction.dot(_diff);
        const d2diff = r2.direction.dot(_diff);
        const denom = d1d1 * d2d2 - d1d2 * d1d2;
        if (Math.abs(denom) < 1e-8) continue;

        const s = (d1diff * d2d2 - d2diff * d1d2) / denom;
        const t = (d1diff * d1d2 - d2diff * d1d1) / denom;

        // Midpoint of closest approach
        const px = r1.origin.x + s * r1.direction.x;
        const py = r1.origin.y + s * r1.direction.y;
        const pz = r1.origin.z + s * r1.direction.z;
        const qx = r2.origin.x + t * r2.direction.x;
        const qy = r2.origin.y + t * r2.direction.y;
        const qz = r2.origin.z + t * r2.direction.z;

        // Gap between closest points — skip if lines don't actually get close in 3D
        const gap = Math.sqrt((px-qx)**2 + (py-qy)**2 + (pz-qz)**2);
        if (gap > 2.0) continue; // world units

        const mx = (px + qx) / 2;
        const my = (py + qy) / 2;
        const mz = (pz + qz) / 2;

        _candidate.set(mx, my, mz);
        this.toScreen(_candidate);
        const dx = _screenPos.x - cursorX;
        const dy = _screenPos.y - cursorY;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < bestDist) {
          bestDist = dist;
          outResult.type = 'inference';
          outResult.point.set(mx, my, mz);
          // Blend colors of the two rays
          outResult.color = r1.color;
          outResult.associatedDirection = null;
          found = true;
        }
      }
    }
    return found;
  }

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

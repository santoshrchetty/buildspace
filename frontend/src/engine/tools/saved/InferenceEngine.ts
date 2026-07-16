/**
 * InferenceEngine: Zero-allocation snap targeting with edge direction extraction
 * for parallel inference constraints.
 */

import { Vector3, Vector2, Camera, Ray } from 'three';
import { TopologyGraph } from './TopologyGraph';
import { CameraRef } from '../engine/CoreApp';

export type SnapType = 'endpoint' | 'midpoint' | 'none';

export interface SnapResult {
  point: Vector3;
  type: SnapType;
  color: number | null;
  associatedDirection: Vector3 | null;
}

const SNAP_PIXEL_RADIUS = 16;

const _projected = new Vector3();
const _candidate = new Vector3();
const _vA = new Vector3();
const _vB = new Vector3();
const _screenPos = new Vector2();

export class InferenceEngine {
  constructor(
    private graph: TopologyGraph,
    private cameraRef: CameraRef,
    private canvasWidth: () => number,
    private canvasHeight: () => number
  ) {}

  private toScreen(worldPoint: Vector3): void {
    _projected.copy(worldPoint).project(this.cameraRef.current);
    _screenPos.x = (_projected.x * 0.5 + 0.5) * this.canvasWidth();
    _screenPos.y = (-_projected.y * 0.5 + 0.5) * this.canvasHeight();
  }

  public snapFromRay(_ray: Ray, ndc: Vector2, outResult: SnapResult): void {
    const cursorX = (ndc.x * 0.5 + 0.5) * this.canvasWidth();
    const cursorY = (-ndc.y * 0.5 + 0.5) * this.canvasHeight();
    this.snap(cursorX, cursorY, outResult);
  }

  public snap(cursorX: number, cursorY: number, outResult: SnapResult): void {
    outResult.type = 'none';
    outResult.color = null;
    if (outResult.associatedDirection) outResult.associatedDirection.set(0, 0, 0);

    let bestDist = SNAP_PIXEL_RADIUS;
    let bestEdgeIdx = -1;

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

    // Extract edge direction if midpoint won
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

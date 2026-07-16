/**
 * PushPullTool: Click a face to select it, drag to extrude along its normal.
 * SketchUp-style push/pull — creates new side faces and moves the selected face.
 */

import { Vector3, Raycaster, Triangle, Plane, Ray } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph, type Face, type Vertex } from './TopologyGraph';
import { GeometryRenderer } from './GeometryRenderer';

const _tri = new Triangle();
const _intersection = new Vector3();
const _normal = new Vector3();
const _dragPlane = new Plane();
const _dragPoint = new Vector3();
const _startDrag = new Vector3();

export class PushPullTool implements Tool {
  readonly name = 'pushpull';

  private selectedFaceId: number | null = null;
  private dragging = false;
  private startDistance = 0;
  private faceNormal = new Vector3();
  private faceCenter = new Vector3();

  constructor(
    private graph: TopologyGraph,
    private geoRenderer: GeometryRenderer
  ) {}

  public onDeactivate(): void {
    this.selectedFaceId = null;
    this.dragging = false;
  }

  public onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;

    const faceId = this.raycastFace(ctx.ray);
    if (faceId === null) {
      this.selectedFaceId = null;
      return;
    }

    this.selectedFaceId = faceId;
    const face = this.graph.getFace(faceId)!;
    this.faceNormal.set(face.normal[0], face.normal[1], face.normal[2]);

    // Compute face center for drag plane
    this.faceCenter.set(0, 0, 0);
    const verts = face.triangulatedVertices;
    for (const v of verts) {
      this.faceCenter.x += v.x;
      this.faceCenter.y += v.y;
      this.faceCenter.z += v.z;
    }
    this.faceCenter.divideScalar(verts.length);

    // Set up drag plane perpendicular to camera but containing the normal direction
    // Use a plane that contains the face normal as its tangent
    _dragPlane.setFromNormalAndCoplanarPoint(
      this.getDragPlaneNormal(ctx.ray),
      this.faceCenter
    );

    if (ctx.ray.intersectPlane(_dragPlane, _startDrag)) {
      this.dragging = true;
      this.startDistance = 0;
    }
  }

  public onMouseMove(ctx: ViewportEventContext): void {
    if (!this.dragging || this.selectedFaceId === null) return;

    if (!ctx.ray.intersectPlane(_dragPlane, _dragPoint)) return;

    // Project drag delta onto face normal to get extrusion distance
    const delta = _dragPoint.clone().sub(_startDrag);
    const distance = delta.dot(this.faceNormal);

    // We'll commit on mouse up with the final distance
    this.startDistance = distance;
  }

  public onMouseUp(ctx: ViewportEventContext): void {
    if (!this.dragging || this.selectedFaceId === null) {
      this.dragging = false;
      return;
    }

    const distance = this.startDistance;
    this.dragging = false;

    if (Math.abs(distance) < 0.01) return;

    this.extrudeFace(this.selectedFaceId, distance);
    this.selectedFaceId = null;
  }

  public onKeyDown(ctx: ViewportEventContext): void {
    const e = ctx.originalEvent as KeyboardEvent;
    if (e.key === 'Escape') this.onDeactivate();
  }

  // ─── Private ─────────────────────────────────────────────────────────────

  private getDragPlaneNormal(ray: Ray): Vector3 {
    // Plane perpendicular to camera view that contains the extrusion axis
    const viewDir = ray.direction.clone();
    const cross = new Vector3().crossVectors(this.faceNormal, viewDir);
    const planeNormal = new Vector3().crossVectors(cross, this.faceNormal).normalize();
    // If degenerate (looking straight at face), use camera direction
    if (planeNormal.lengthSq() < 1e-6) return viewDir.clone().normalize();
    return planeNormal;
  }

  private raycastFace(ray: Ray): number | null {
    const faces = this.graph.getAllFaces();
    let bestDist = Infinity;
    let bestFaceId: number | null = null;

    for (const face of faces) {
      const tris = face.triangulatedVertices;
      for (let i = 0; i < tris.length; i += 3) {
        _tri.a.set(tris[i].x, tris[i].y, tris[i].z);
        _tri.b.set(tris[i + 1].x, tris[i + 1].y, tris[i + 1].z);
        _tri.c.set(tris[i + 2].x, tris[i + 2].y, tris[i + 2].z);

        const hit = ray.intersectTriangle(_tri.a, _tri.b, _tri.c, false, _intersection);
        if (hit) {
          const dist = _intersection.distanceTo(ray.origin);
          if (dist < bestDist) {
            bestDist = dist;
            bestFaceId = face.id;
          }
        }
      }
    }
    return bestFaceId;
  }

  /**
   * Extrude a face along its normal by `distance`.
   * Creates 4 new side faces (for a quad) and moves the original face vertices.
   */
  private extrudeFace(faceId: number, distance: number): void {
    const face = this.graph.getFace(faceId);
    if (!face) return;

    const normal = new Vector3(face.normal[0], face.normal[1], face.normal[2]);
    const offset = normal.clone().multiplyScalar(distance);

    // Get ordered vertices of the face
    const orderedEdgeIds = face.edgeIds;
    const orderedVerts = this.getOrderedFaceVertices(orderedEdgeIds);
    if (orderedVerts.length < 3) return;

    // Create new vertices (offset copies)
    const newVertexIds: number[] = [];
    for (const v of orderedVerts) {
      const nv = this.graph.addVertex(v.x + offset.x, v.y + offset.y, v.z + offset.z);
      newVertexIds.push(nv);
    }

    // Create top face edges (the extruded face)
    for (let i = 0; i < newVertexIds.length; i++) {
      const next = (i + 1) % newVertexIds.length;
      this.graph.addEdge(newVertexIds[i], newVertexIds[next]);
    }

    // Create vertical edges and side faces
    const oldVertexIds = orderedVerts.map(v => v.id);
    for (let i = 0; i < oldVertexIds.length; i++) {
      this.graph.addEdge(oldVertexIds[i], newVertexIds[i]);
    }

    this.geoRenderer.markDirty();
  }

  private getOrderedFaceVertices(edgeIds: number[]): Vertex[] {
    if (edgeIds.length === 0) return [];
    const result: Vertex[] = [];
    const firstEdge = this.graph.getAllEdges().find(e => e.id === edgeIds[0]);
    if (!firstEdge) return [];

    let currentVertexId = firstEdge.vertexA;
    result.push(this.graph.getVertex(currentVertexId)!);

    for (let i = 0; i < edgeIds.length; i++) {
      const edge = this.graph.getAllEdges().find(e => e.id === edgeIds[i]);
      if (!edge) break;
      currentVertexId = (edge.vertexA === currentVertexId) ? edge.vertexB : edge.vertexA;
      if (i < edgeIds.length - 1 || currentVertexId !== result[0].id) {
        result.push(this.graph.getVertex(currentVertexId)!);
      }
    }
    return result;
  }
}

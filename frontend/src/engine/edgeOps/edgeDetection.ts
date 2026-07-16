/**
 * Edge detection for CSG objects.
 * Operates on world-space vertex buffers.
 */
import * as THREE from 'three';
import type { CSGObject, FaceGroup } from '@/types';

export interface Edge {
  v0: THREE.Vector3;
  v1: THREE.Vector3;
  face0: FaceGroup;
  face1: FaceGroup;
  triIndices0: number[];
  triIndices1: number[];
}

/**
 * Detect edges shared by exactly 2 distinct faces in a CSG object.
 */
export function detectEdges(obj: CSGObject): Edge[] {
  if (!obj.faces || obj.faces.length < 2) return [];

  const edges: Edge[] = [];
  const edgeMap = new Map<string, { face: FaceGroup; triIndices: number[] }[]>();

  for (const face of obj.faces) {
    const seenEdgesInFace = new Set<string>();
    for (const triIdx of face.triIndices) {
      const base = triIdx * 9;
      const verts = [
        new THREE.Vector3(obj.vertices[base], obj.vertices[base + 1], obj.vertices[base + 2]),
        new THREE.Vector3(obj.vertices[base + 3], obj.vertices[base + 4], obj.vertices[base + 5]),
        new THREE.Vector3(obj.vertices[base + 6], obj.vertices[base + 7], obj.vertices[base + 8]),
      ];

      for (let i = 0; i < 3; i++) {
        const v0 = verts[i];
        const v1 = verts[(i + 1) % 3];
        const key = edgeKey(v0, v1);
        if (seenEdgesInFace.has(key)) continue;
        seenEdgesInFace.add(key);
        const list = edgeMap.get(key) || [];
        list.push({ face, triIndices: [triIdx] });
        edgeMap.set(key, list);
      }
    }
  }

  for (const [key, faces] of edgeMap.entries()) {
    if (faces.length === 2) {
      const [v0Str, v1Str] = key.split('|');
      edges.push({
        v0: parseVertex(v0Str),
        v1: parseVertex(v1Str),
        face0: faces[0].face,
        face1: faces[1].face,
        triIndices0: faces[0].triIndices,
        triIndices1: faces[1].triIndices,
      });
    }
  }

  return edges;
}

/**
 * Find closest edge to a world-space point.
 */
export function findClosestEdge(edges: Edge[], point: THREE.Vector3, maxDist = 0.5): Edge | null {
  let closest: Edge | null = null;
  let minDist = maxDist;

  for (const edge of edges) {
    const dist = distanceToEdge(point, edge.v0, edge.v1);
    if (dist < minDist) {
      minDist = dist;
      closest = edge;
    }
  }

  return closest;
}

/**
 * Compute the in-face perpendicular vector pointing into the face from the edge,
 * using the face triangle's winding order.
 */
export function getInFacePerp(
  vertices: number[],
  triIdx: number,
  faceNormal: THREE.Vector3,
  v0: THREE.Vector3,
  v1: THREE.Vector3
): THREE.Vector3 {
  const base = triIdx * 9;
  const vA = new THREE.Vector3(vertices[base], vertices[base + 1], vertices[base + 2]);
  const vB = new THREE.Vector3(vertices[base + 3], vertices[base + 4], vertices[base + 5]);
  const vC = new THREE.Vector3(vertices[base + 6], vertices[base + 7], vertices[base + 8]);

  const triEdges = [
    { start: vA, end: vB },
    { start: vB, end: vC },
    { start: vC, end: vA },
  ];

  const tol = 1e-4;
  let windingEdgeDir: THREE.Vector3 | null = null;

  for (const e of triEdges) {
    if ((e.start.distanceTo(v0) < tol && e.end.distanceTo(v1) < tol) ||
      (e.start.distanceTo(v1) < tol && e.end.distanceTo(v0) < tol)) {
      windingEdgeDir = e.end.clone().sub(e.start).normalize();
      break;
    }
  }

  if (!windingEdgeDir) {
    windingEdgeDir = v1.clone().sub(v0).normalize();
  }

  return new THREE.Vector3().crossVectors(faceNormal, windingEdgeDir).normalize();
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function edgeKey(v0: THREE.Vector3, v1: THREE.Vector3): string {
  const k0 = `${v0.x.toFixed(4)},${v0.y.toFixed(4)},${v0.z.toFixed(4)}`;
  const k1 = `${v1.x.toFixed(4)},${v1.y.toFixed(4)},${v1.z.toFixed(4)}`;
  return k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
}

function parseVertex(str: string): THREE.Vector3 {
  const [x, y, z] = str.split(',').map(Number);
  return new THREE.Vector3(x, y, z);
}

function distanceToEdge(point: THREE.Vector3, v0: THREE.Vector3, v1: THREE.Vector3): number {
  const edge = v1.clone().sub(v0);
  const len = edge.length();
  if (len < 0.0001) return point.distanceTo(v0);
  const t = Math.max(0, Math.min(1, point.clone().sub(v0).dot(edge) / (len * len)));
  const projection = v0.clone().add(edge.multiplyScalar(t));
  return point.distanceTo(projection);
}

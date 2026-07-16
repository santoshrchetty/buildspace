import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import earcut from 'earcut';
import type { FaceGroup } from '@/types';

// ─── Shared constants ─────────────────────────────────────────────────────────

const QUANT = 100000;
const DIST_EPS = 0.002;
const AREA_EPS = 1e-10;

// ─── Shared plane basis utility ───────────────────────────────────────────────

/** Build a stable orthonormal tangent/bitangent basis for a given normal. */
export function buildPlaneBasis(normal: THREE.Vector3): { tangent: THREE.Vector3; bitangent: THREE.Vector3 } {
  const n = normal.clone().normalize();
  const tangent = new THREE.Vector3();
  if (Math.abs(n.z) < 0.9) tangent.crossVectors(n, new THREE.Vector3(0, 0, 1));
  else tangent.crossVectors(n, new THREE.Vector3(0, 1, 0));
  tangent.normalize();
  const bitangent = new THREE.Vector3().crossVectors(n, tangent).normalize();
  return { tangent, bitangent };
}

/**
 * Rebuild explicit face groups from a flat vertex buffer.
 * Groups connected triangles by normal+plane, extracts outer loop and holes.
 * Optionally retrangulates faces with holes using earcut for clean geometry.
 * Returns { faces, vertices, normals } — vertices/normals may be modified if retrangulation occurs.
 */
export function buildFaceGroups(vertices: number[], retrangulate = true): FaceGroup[] {
  const triCount = vertices.length / 9;
  if (triCount === 0) return [];

  // Precompute per-triangle data
  const triNormals: THREE.Vector3[] = [];
  const triPlaneD: number[] = [];

  for (let i = 0; i < triCount; i++) {
    const base = i * 9;
    const v0 = new THREE.Vector3(vertices[base], vertices[base+1], vertices[base+2]);
    const v1 = new THREE.Vector3(vertices[base+3], vertices[base+4], vertices[base+5]);
    const v2 = new THREE.Vector3(vertices[base+6], vertices[base+7], vertices[base+8]);
    const cross = new THREE.Vector3().crossVectors(v1.clone().sub(v0), v2.clone().sub(v0));
    // Skip degenerate triangles (zero area)
    if (cross.lengthSq() < AREA_EPS) {
      triNormals.push(new THREE.Vector3());
      triPlaneD.push(0);
      continue;
    }
    const n = cross.normalize();
    triNormals.push(n);
    triPlaneD.push(n.dot(v0));
  }

  // Build edge adjacency
  function vtxKey(x: number, y: number, z: number) {
    return `${Math.round(x * QUANT)},${Math.round(y * QUANT)},${Math.round(z * QUANT)}`;
  }
  function edgeKey(a: string, b: string) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  const edgeToTris = new Map<string, number[]>();
  for (let i = 0; i < triCount; i++) {
    const base = i * 9;
    const keys = [
      vtxKey(vertices[base], vertices[base+1], vertices[base+2]),
      vtxKey(vertices[base+3], vertices[base+4], vertices[base+5]),
      vtxKey(vertices[base+6], vertices[base+7], vertices[base+8]),
    ];
    for (const ek of [edgeKey(keys[0], keys[1]), edgeKey(keys[1], keys[2]), edgeKey(keys[2], keys[0])]) {
      const list = edgeToTris.get(ek) || [];
      list.push(i);
      edgeToTris.set(ek, list);
    }
  }

  // BFS flood fill to group connected coplanar triangles
  const assigned = new Array(triCount).fill(false);
  const faces: FaceGroup[] = [];

  for (let seed = 0; seed < triCount; seed++) {
    if (assigned[seed]) continue;
    if (triNormals[seed].lengthSq() < 0.0001) { assigned[seed] = true; continue; }

    const refN = triNormals[seed];
    const refD = triPlaneD[seed];
    const group: number[] = [];
    const queue: number[] = [seed];
    let head = 0;
    assigned[seed] = true;

    while (head < queue.length) {
      const curr = queue[head++];
      group.push(curr);

      const base = curr * 9;
      const keys = [
        vtxKey(vertices[base], vertices[base+1], vertices[base+2]),
        vtxKey(vertices[base+3], vertices[base+4], vertices[base+5]),
        vtxKey(vertices[base+6], vertices[base+7], vertices[base+8]),
      ];

      for (const ek of [edgeKey(keys[0], keys[1]), edgeKey(keys[1], keys[2]), edgeKey(keys[2], keys[0])]) {
        const neighbors = edgeToTris.get(ek);
        if (!neighbors) continue;
        for (const ni of neighbors) {
          if (assigned[ni]) continue;
          if (triNormals[ni].dot(refN) > 0.99 && Math.abs(triPlaneD[ni] - refD) < 0.01) {
            assigned[ni] = true;
            queue.push(ni);
          }
        }
      }
    }

    // Extract boundary loops for this face group
    const { outerLoop, holes } = extractLoops(vertices, group, refN);

    faces.push({
      id: uuid(),
      triIndices: group,
      normal: [refN.x, refN.y, refN.z],
      outerLoop,
      holes,
    });
  }

  return faces;
}

/**
 * Extract boundary loops from a face group's triangles.
 * Classifies into outer loop (largest signed area) and holes.
 */
function extractLoops(
  vertices: number[],
  triIndices: number[],
  normal: THREE.Vector3
): { outerLoop: number[][]; holes: number[][][] } {
  // Find boundary edges (appear exactly once)
  function vtxKey(x: number, y: number, z: number) {
    return `${Math.round(x * QUANT)},${Math.round(y * QUANT)},${Math.round(z * QUANT)}`;
  }
  function edgeKeyFn(a: string, b: string) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  const edgeCount = new Map<string, { a: number[]; b: number[]; count: number }>();

  for (const triIdx of triIndices) {
    const base = triIdx * 9;
    const verts = [
      [vertices[base], vertices[base+1], vertices[base+2]],
      [vertices[base+3], vertices[base+4], vertices[base+5]],
      [vertices[base+6], vertices[base+7], vertices[base+8]],
    ];
    const keys = verts.map(v => vtxKey(v[0], v[1], v[2]));
    const edges: [number, number][] = [[0,1],[1,2],[2,0]];

    for (const [ai, bi] of edges) {
      const ek = edgeKeyFn(keys[ai], keys[bi]);
      const existing = edgeCount.get(ek);
      if (existing) existing.count++;
      else edgeCount.set(ek, { a: verts[ai], b: verts[bi], count: 1 });
    }
  }

  const boundaryEdges: { a: number[]; b: number[] }[] = [];
  for (const edge of edgeCount.values()) {
    if (edge.count === 1) boundaryEdges.push({ a: edge.a, b: edge.b });
  }

  if (boundaryEdges.length === 0) return { outerLoop: [], holes: [] };

  // Chain edges into loops
  const loops: number[][][] = [];
  const used = new Set<number>();

  while (used.size < boundaryEdges.length) {
    let startIdx = -1;
    for (let i = 0; i < boundaryEdges.length; i++) {
      if (!used.has(i)) { startIdx = i; break; }
    }
    if (startIdx === -1) break;

    const loop: number[][] = [boundaryEdges[startIdx].a, boundaryEdges[startIdx].b];
    used.add(startIdx);

    for (let iter = 0; iter < boundaryEdges.length; iter++) {
      const last = loop[loop.length - 1];
      let found = false;
      for (let i = 0; i < boundaryEdges.length; i++) {
        if (used.has(i)) continue;
        const e = boundaryEdges[i];
        if (dist3(e.a, last) < DIST_EPS) { loop.push(e.b); used.add(i); found = true; break; }
        else if (dist3(e.b, last) < DIST_EPS) { loop.push(e.a); used.add(i); found = true; break; }
      }
      if (!found) break;
    }

    // Remove closing duplicate
    if (loop.length > 2 && dist3(loop[0], loop[loop.length - 1]) < DIST_EPS) loop.pop();
    if (loop.length >= 3) loops.push(loop);
  }

  if (loops.length === 0) return { outerLoop: [], holes: [] };
  if (loops.length === 1) return { outerLoop: loops[0], holes: [] };

  // Classify: compute signed area projected onto the face plane
  // Largest absolute area = outer loop
  const areas = loops.map(loop => signedArea2D(loop, normal));
  let outerIdx = 0;
  let maxArea = Math.abs(areas[0]);
  for (let i = 1; i < areas.length; i++) {
    if (Math.abs(areas[i]) > maxArea) {
      maxArea = Math.abs(areas[i]);
      outerIdx = i;
    }
  }

  const outerLoop = loops[outerIdx];
  const holes = loops.filter((_, i) => i !== outerIdx);

  return { outerLoop, holes };
}

/** Signed area of a 3D polygon projected onto the plane defined by normal */
function signedArea2D(loop: number[][], normal: THREE.Vector3): number {
  const { tangent, bitangent } = buildPlaneBasis(normal);

  let area = 0;
  for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length;
    const pi = new THREE.Vector3(loop[i][0], loop[i][1], loop[i][2]);
    const pj = new THREE.Vector3(loop[j][0], loop[j][1], loop[j][2]);
    const xi = pi.dot(tangent), yi = pi.dot(bitangent);
    const xj = pj.dot(tangent), yj = pj.dot(bitangent);
    area += (xi * yj - xj * yi);
  }
  return area / 2;
}

function dist3(a: number[], b: number[]): number {
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  return Math.sqrt(dx*dx + dy*dy + dz*dz);
}

/**
 * Rebuild face groups AND retrangulate faces with holes using earcut.
 * Returns clean vertices, normals, and face groups.
 */
export function rebuildMeshWithFaces(inputVertices: number[], inputNormals: number[]): {
  vertices: number[];
  normals: number[];
  faces: FaceGroup[];
} {
  const faces = buildFaceGroups(inputVertices);

  // Check if any face has holes — if not, return as-is
  const hasHoles = faces.some(f => f.holes && f.holes.length > 0);
  if (!hasHoles) return { vertices: inputVertices, normals: inputNormals, faces };

  // Retrangulate faces with holes, rebuild vertex buffer
  const newVertices: number[] = [];
  const newNormals: number[] = [];
  const newFaces: FaceGroup[] = [];

  for (const face of faces) {
    if (!face.holes || face.holes.length === 0 || !face.outerLoop || face.outerLoop.length < 3) {
      // No holes — keep original triangles
      const triIndices: number[] = [];
      for (const triIdx of face.triIndices) {
        const newTriIdx = newVertices.length / 9;
        const base = triIdx * 9;
        for (let k = 0; k < 9; k++) newVertices.push(inputVertices[base + k]);
        const n = face.normal;
        newNormals.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
        triIndices.push(newTriIdx);
      }
      newFaces.push({ ...face, triIndices });
    } else {
      // Has holes — retrangulate with earcut
      const normal = new THREE.Vector3(face.normal[0], face.normal[1], face.normal[2]);
      const retri = triangulateFaceWithHoles(face.outerLoop, face.holes, normal);
      if (retri) {
        const triIndices: number[] = [];
        for (let i = 0; i < retri.length; i += 9) {
          const newTriIdx = newVertices.length / 9;
          for (let k = 0; k < 9; k++) newVertices.push(retri[i + k]);
          newNormals.push(normal.x, normal.y, normal.z, normal.x, normal.y, normal.z, normal.x, normal.y, normal.z);
          triIndices.push(newTriIdx);
        }
        newFaces.push({ ...face, triIndices });
      } else {
        // Fallback: keep original
        const triIndices: number[] = [];
        for (const triIdx of face.triIndices) {
          const newTriIdx = newVertices.length / 9;
          const base = triIdx * 9;
          for (let k = 0; k < 9; k++) newVertices.push(inputVertices[base + k]);
          const n = face.normal;
          newNormals.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
          triIndices.push(newTriIdx);
        }
        newFaces.push({ ...face, triIndices });
      }
    }
  }

  return { vertices: newVertices, normals: newNormals, faces: newFaces };
}

/** Triangulate a face polygon with holes using earcut, returning flat vertex array */
function triangulateFaceWithHoles(outerLoop: number[][], holes: number[][][], normal: THREE.Vector3): number[] | null {
  const { tangent, bitangent } = buildPlaneBasis(normal);

  // Project all points to 2D
  const coords2d: number[] = [];
  const points3d: number[][] = [];
  const holeIndices: number[] = [];

  // Outer loop
  for (const p of outerLoop) {
    const v = new THREE.Vector3(p[0], p[1], p[2]);
    coords2d.push(v.dot(tangent), v.dot(bitangent));
    points3d.push(p);
  }

  // Holes
  for (const hole of holes) {
    holeIndices.push(points3d.length);
    for (const p of hole) {
      const v = new THREE.Vector3(p[0], p[1], p[2]);
      coords2d.push(v.dot(tangent), v.dot(bitangent));
      points3d.push(p);
    }
  }

  // Triangulate
  const indices = earcut(coords2d, holeIndices.length > 0 ? holeIndices : undefined, 2);
  if (indices.length === 0) return null;

  // Build flat vertex array from triangulation
  const result: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = points3d[indices[i]];
    const b = points3d[indices[i + 1]];
    const c = points3d[indices[i + 2]];
    result.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  }

  return result;
}

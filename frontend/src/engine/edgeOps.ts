/**
 * Fast procedural edge operations for 3D meshes
 * Uses hybrid approach: direct manipulation + CSG for complex cases
 */
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { bvhSubtract } from './bvhCsg';
import { buildFaceGroups } from './faceGroups';
import type { CSGObject, FaceGroup, ObjectType, PrimitiveObject, ProfileObject } from '@/types';

/**
 * Convert any solid object type to a CSGObject by extracting its Three.js geometry.
 * Returns null for non-solid types (wall, floor, furniture, opening).
 */
export function objectToCSG(obj: ObjectType): CSGObject | null {
  let geo: THREE.BufferGeometry | null = null;

  if (obj.type === 'csg') return obj;

  if (obj.type === 'box') {
    const d = (obj as PrimitiveObject).dimensions;
    geo = new THREE.BoxGeometry(d.width ?? 1, d.height ?? 1, d.depth ?? 1);
  } else if (obj.type === 'sphere') {
    const d = (obj as PrimitiveObject).dimensions;
    geo = new THREE.SphereGeometry(d.radius ?? 0.5, 32, 32);
  } else if (obj.type === 'cylinder') {
    const d = (obj as PrimitiveObject).dimensions;
    geo = new THREE.CylinderGeometry(d.radius ?? 0.5, d.radius ?? 0.5, d.height ?? 1, 32);
  } else if (obj.type === 'profile') {
    const p = obj as ProfileObject;
    if (p.extrudeHeight <= 0) {
      console.log('Profile not extruded, skipping:', p.name, 'extrudeHeight:', p.extrudeHeight);
      return null;
    }
    const shape = buildThreeShape(p);
    if (!shape) {
      console.error('Failed to build shape for profile:', p.name, 'shape type:', p.shape);
      return null;
    }
    geo = new THREE.ExtrudeGeometry(shape, { depth: p.extrudeHeight, bevelEnabled: false });
    console.log('Successfully converted profile to CSG:', p.name, 'shape:', p.shape, 'height:', p.extrudeHeight);
  } else {
    return null;
  }

  // Apply object transform so vertices are in world-local space
  // For profiles, match the rotation applied in ProfileMesh rendering
  let rotation = new THREE.Euler(...obj.rotation);
  if (obj.type === 'profile') {
    rotation = new THREE.Euler(-Math.PI / 2 + obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  }

  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...obj.position),
    new THREE.Quaternion().setFromEuler(rotation),
    new THREE.Vector3(...obj.scale)
  );
  geo.applyMatrix4(matrix);
  geo.computeVertexNormals();

  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  nonIndexed.computeVertexNormals();

  const posArr = Array.from(nonIndexed.getAttribute('position').array as Float32Array);
  const normArr = Array.from(nonIndexed.getAttribute('normal').array as Float32Array);

  if (posArr.length === 0) {
    console.error('Generated geometry has no vertices for object:', obj.name);
    return null;
  }

  const faces = buildFaceGroups(posArr);

  if (!faces || faces.length === 0) {
    console.error('Failed to build face groups for object:', obj.name);
    return null;
  }

  console.log('CSG conversion complete:', obj.name, 'vertices:', posArr.length / 3, 'faces:', faces.length);

  return {
    id: obj.id,
    name: obj.name,
    type: 'csg',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    materialId: obj.materialId,
    visible: obj.visible,
    locked: obj.locked,
    vertices: posArr,
    normals: normArr,
    faces,
  };
}

function buildThreeShape(p: ProfileObject): THREE.Shape | null {
  const shape = new THREE.Shape();
  switch (p.shape) {
    case 'rectangle': {
      if (!p.points || p.points.length !== 4) return null;
      // Match ProfileMesh rendering: Y-axis flip
      shape.moveTo(p.points[0][0], -p.points[0][1]);
      shape.lineTo(p.points[1][0], -p.points[1][1]);
      shape.lineTo(p.points[2][0], -p.points[2][1]);
      shape.lineTo(p.points[3][0], -p.points[3][1]);
      shape.closePath();
      break;
    }
    case 'polygon': {
      if (!p.points || p.points.length < 3) return null;
      // Match ProfileMesh rendering: Y-axis flip
      shape.moveTo(p.points[0][0], -p.points[0][1]);
      for (let i = 1; i < p.points.length; i++) {
        shape.lineTo(p.points[i][0], -p.points[i][1]);
      }
      shape.closePath();
      break;
    }
    case 'circle': {
      if (!p.radius) return null;
      shape.absarc(0, 0, p.radius, 0, Math.PI * 2, false);
      break;
    }
    default:
      return null;
  }
  return shape;
}

export interface Edge {
  v0: THREE.Vector3;
  v1: THREE.Vector3;
  face0: FaceGroup;
  face1: FaceGroup;
  triIndices0: number[];
  triIndices1: number[];
}

/**
 * Detect edges in a CSG object
 */
export function detectEdges(obj: CSGObject): Edge[] {
  if (!obj.faces || obj.faces.length < 2) return [];

  const edges: Edge[] = [];
  const edgeMap = new Map<string, { face: FaceGroup; triIndices: number[] }[]>();

  // Build edge adjacency — deduplicate by face identity so multi-triangle faces
  // don't produce more than one entry per face per geometric edge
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

  // Find edges shared by exactly 2 distinct faces
  for (const [key, faces] of edgeMap.entries()) {
    if (faces.length === 2) {
      const [v0Str, v1Str] = key.split('|');
      const v0 = parseVertex(v0Str);
      const v1 = parseVertex(v1Str);

      edges.push({
        v0,
        v1,
        face0: faces[0].face,
        face1: faces[1].face,
        triIndices0: faces[0].triIndices,
        triIndices1: faces[1].triIndices,
      });
    }
  }

  return edges;
}

function edgeKey(v0: THREE.Vector3, v1: THREE.Vector3): string {
  const k0 = `${v0.x.toFixed(4)},${v0.y.toFixed(4)},${v0.z.toFixed(4)}`;
  const k1 = `${v1.x.toFixed(4)},${v1.y.toFixed(4)},${v1.z.toFixed(4)}`;
  return k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
}

function parseVertex(str: string): THREE.Vector3 {
  const [x, y, z] = str.split(',').map(Number);
  return new THREE.Vector3(x, y, z);
}

/**
 * Find closest edge to a point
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

function distanceToEdge(point: THREE.Vector3, v0: THREE.Vector3, v1: THREE.Vector3): number {
  const edge = v1.clone().sub(v0);
  const len = edge.length();
  if (len < 0.0001) return point.distanceTo(v0);

  const t = Math.max(0, Math.min(1, point.clone().sub(v0).dot(edge) / (len * len)));
  const projection = v0.clone().add(edge.multiplyScalar(t));
  return point.distanceTo(projection);
}

/**
 * Apply chamfer to an edge using CSG union with chamfer solid
 */
export function applyChamferToEdge(obj: CSGObject, edge: Edge, distance: number): CSGObject {
  const sourceGeo = new THREE.BufferGeometry();
  sourceGeo.setAttribute('position', new THREE.Float32BufferAttribute(obj.vertices, 3));
  sourceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(obj.normals, 3));
  sourceGeo.computeVertexNormals();

  const chamferGeo = buildChamferSolid(obj.vertices, edge, distance);
  if (!chamferGeo) return obj;

  // Subtract chamfer cutter from original geometry
  try {
    const resultGeo = bvhSubtract(sourceGeo, new THREE.Matrix4(), chamferGeo, new THREE.Matrix4());
    const posAttr = resultGeo.getAttribute('position');
    const normAttr = resultGeo.getAttribute('normal');

    if (!posAttr || posAttr.count === 0) {
      console.error('Chamfer CSG operation produced empty geometry');
      return obj;
    }

    const resultVertices = Array.from(posAttr.array as Float32Array);
    const resultNormals = normAttr ? Array.from(normAttr.array as Float32Array) : [];
    const faces = buildFaceGroups(resultVertices);

    return {
      ...obj,
      id: uuid(),
      vertices: resultVertices,
      normals: resultNormals.length > 0 ? resultNormals : resultVertices,
      faces,
    };
  } catch (error) {
    console.error('Chamfer operation failed:', error);
    return obj;
  }
}

/**
 * Compute the mathematically correct in-face perpendicular vector pointing
 * into the face from the edge, using the face triangle's winding order.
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
    { start: vC, end: vA }
  ];

  const tol = 1e-4;
  let windingEdgeDir: THREE.Vector3 | null = null;

  for (const edge of triEdges) {
    if ((edge.start.distanceTo(v0) < tol && edge.end.distanceTo(v1) < tol) ||
      (edge.start.distanceTo(v1) < tol && edge.end.distanceTo(v0) < tol)) {
      windingEdgeDir = edge.end.clone().sub(edge.start).normalize();
      break;
    }
  }

  if (!windingEdgeDir) {
    // Fallback if not found: use simple geometric edge vector
    windingEdgeDir = v1.clone().sub(v0).normalize();
  }

  // Winding order is CCW relative to normal.
  // The vector pointing into the triangle from windingEdgeDir is cross(normal, windingEdgeDir).
  const perp = new THREE.Vector3().crossVectors(faceNormal, windingEdgeDir).normalize();
  return perp;
}

function buildChamferSolid(vertices: number[], edge: Edge, distance: number): THREE.BufferGeometry | null {
  const n0 = new THREE.Vector3(...edge.face0.normal).normalize();
  const n1 = new THREE.Vector3(...edge.face1.normal).normalize();

  // Get in-face perpendiculars using winding order of the triangles
  if (edge.triIndices0.length === 0 || edge.triIndices1.length === 0) return null;
  const perp0 = getInFacePerp(vertices, edge.triIndices0[0], n0, edge.v0, edge.v1);
  const perp1 = getInFacePerp(vertices, edge.triIndices1[0], n1, edge.v0, edge.v1);

  // Create small triangular prism at exact distance
  const a0 = edge.v0.clone();
  const a1 = edge.v1.clone();
  const b0 = edge.v0.clone().addScaledVector(perp0, distance);
  const b1 = edge.v1.clone().addScaledVector(perp0, distance);
  const c0 = edge.v0.clone().addScaledVector(perp1, distance);
  const c1 = edge.v1.clone().addScaledVector(perp1, distance);

  const positions: number[] = [];

  // Triangular prism (5 faces)
  addQuad(positions, a0, a1, b1, b0); // Side 1
  addQuad(positions, a0, c0, c1, a1); // Side 2
  addQuad(positions, b0, b1, c1, c0); // Chamfer face
  addTriangle(positions, a0, b0, c0); // End cap 1
  addTriangle(positions, a1, c1, b1); // End cap 2

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function addQuad(positions: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
}

function addTriangle(positions: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

/**
 * Apply fillet to an edge using CSG union with rounded solid
 */
export function applyFilletToEdge(obj: CSGObject, edge: Edge, radius: number, segments = 8): CSGObject {
  console.log('applyFilletToEdge called with radius:', radius, 'segments:', segments);

  const sourceGeo = new THREE.BufferGeometry();
  sourceGeo.setAttribute('position', new THREE.Float32BufferAttribute(obj.vertices, 3));
  sourceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(obj.normals, 3));
  sourceGeo.computeVertexNormals();

  console.log('Source geometry vertices:', obj.vertices.length / 3);

  const filletGeo = buildFilletSolid(obj.vertices, edge, radius, segments);
  if (!filletGeo) {
    console.error('buildFilletSolid returned null');
    return obj;
  }

  console.log('Fillet geometry created, attempting CSG subtract...');

  // Subtract fillet cutter from original geometry
  try {
    const resultGeo = bvhSubtract(sourceGeo, new THREE.Matrix4(), filletGeo, new THREE.Matrix4());
    const posAttr = resultGeo.getAttribute('position');
    const normAttr = resultGeo.getAttribute('normal');

    console.log('CSG subtract completed, result vertices:', posAttr ? posAttr.count : 0);

    if (!posAttr || posAttr.count === 0) {
      console.error('Fillet CSG operation produced empty geometry');
      return obj;
    }

    const resultVertices = Array.from(posAttr.array as Float32Array);
    const resultNormals = normAttr ? Array.from(normAttr.array as Float32Array) : [];
    const faces = buildFaceGroups(resultVertices);

    console.log('Fillet operation successful, result faces:', faces.length);

    return {
      ...obj,
      id: uuid(),
      vertices: resultVertices,
      normals: resultNormals.length > 0 ? resultNormals : resultVertices,
      faces,
    };
  } catch (error) {
    console.error('Fillet operation failed:', error);
    return obj;
  }
}

function buildFilletSolid(vertices: number[], edge: Edge, radius: number, segments: number): THREE.BufferGeometry | null {
  const n0 = new THREE.Vector3(...edge.face0.normal).normalize();
  const n1 = new THREE.Vector3(...edge.face1.normal).normalize();

  // Get in-face perpendiculars using winding order of the triangles
  if (edge.triIndices0.length === 0 || edge.triIndices1.length === 0) return null;
  const perp0 = getInFacePerp(vertices, edge.triIndices0[0], n0, edge.v0, edge.v1);
  const perp1 = getInFacePerp(vertices, edge.triIndices1[0], n1, edge.v0, edge.v1);

  console.log('Fillet solid generation:', {
    edge: {
      v0: { x: edge.v0.x.toFixed(3), y: edge.v0.y.toFixed(3), z: edge.v0.z.toFixed(3) },
      v1: { x: edge.v1.x.toFixed(3), y: edge.v1.y.toFixed(3), z: edge.v1.z.toFixed(3) }
    },
    normals: {
      n0: { x: n0.x.toFixed(3), y: n0.y.toFixed(3), z: n0.z.toFixed(3) },
      n1: { x: n1.x.toFixed(3), y: n1.y.toFixed(3), z: n1.z.toFixed(3) }
    },
    perps: {
      perp0: { x: perp0.x.toFixed(3), y: perp0.y.toFixed(3), z: perp0.z.toFixed(3) },
      perp1: { x: perp1.x.toFixed(3), y: perp1.y.toFixed(3), z: perp1.z.toFixed(3) }
    },
    radius,
    segments
  });

  // Check if this is a convex or concave edge by looking at the angle between normals
  const avgNormal = n0.clone().add(n1).normalize();
  const bisector = perp0.clone().add(perp1).normalize();
  const isConvex = bisector.dot(avgNormal) > 0;

  console.log('Edge type:', isConvex ? 'CONVEX' : 'CONCAVE', 'bisector dot avgNormal:', bisector.dot(avgNormal));

  const sign = isConvex ? -1 : 1;

  // Generate quarter-cylinder arc
  const arcPoints0: THREE.Vector3[] = [];
  const arcPoints1: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    // Interpolate between the two perpendiculars with correct sign
    const dir0 = perp0.clone().multiplyScalar(cos).add(perp1.clone().multiplyScalar(sin)).normalize();
    const dir1 = dir0.clone();

    arcPoints0.push(edge.v0.clone().addScaledVector(dir0, sign * radius));
    arcPoints1.push(edge.v1.clone().addScaledVector(dir1, sign * radius));
  }

  const positions: number[] = [];

  // Cylindrical surface
  for (let i = 0; i < segments; i++) {
    addQuad(positions, arcPoints0[i], arcPoints1[i], arcPoints1[i + 1], arcPoints0[i + 1]);
  }

  const a0 = edge.v0.clone();
  const a1 = edge.v1.clone();

  // Flat sides connecting to edge
  addQuad(positions, a0, a1, arcPoints1[0], arcPoints0[0]);
  addQuad(positions, a0, arcPoints0[segments], arcPoints1[segments], a1);

  // End caps (fan triangulation)
  for (let i = 0; i < segments; i++) {
    addTriangle(positions, a0, arcPoints0[i], arcPoints0[i + 1]);
    addTriangle(positions, a1, arcPoints1[i + 1], arcPoints1[i]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();

  console.log('Fillet solid created with', positions.length / 3, 'vertices');
  console.log('First arc point offset from edge:', arcPoints0[0].clone().sub(a0));
  console.log('Last arc point offset from edge:', arcPoints0[segments].clone().sub(a0));

  return geo;
}

/**
 * Fillet operation — rounds an edge with a quarter-cylinder via CSG subtraction.
 */
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { bvhSubtract } from '../bvhCsg';
import { buildFaceGroups } from '../faceGroups';
import { getInFacePerp } from './edgeDetection';
import type { Edge } from './edgeDetection';
import type { CSGObject } from '@/types';

const DEBUG_GEOMETRY = process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && (window as any).__DEBUG_GEOMETRY__;

/**
 * Apply fillet to an edge. Returns a new CSGObject with the edge rounded.
 */
export function applyFilletToEdge(obj: CSGObject, edge: Edge, radius: number, segments = 8): CSGObject {
  const sourceGeo = new THREE.BufferGeometry();
  sourceGeo.setAttribute('position', new THREE.Float32BufferAttribute(obj.vertices, 3));
  sourceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(obj.normals, 3));
  sourceGeo.computeVertexNormals();

  const filletGeo = buildFilletSolid(obj.vertices, edge, radius, segments);
  if (!filletGeo) return obj;

  try {
    const resultGeo = bvhSubtract(sourceGeo, new THREE.Matrix4(), filletGeo, new THREE.Matrix4());
    const posAttr = resultGeo.getAttribute('position');
    const normAttr = resultGeo.getAttribute('normal');

    if (!posAttr || posAttr.count === 0) return obj;

    const resultVertices = Array.from(posAttr.array as Float32Array);
    const resultNormals = normAttr ? Array.from(normAttr.array as Float32Array) : [];
    const faces = buildFaceGroups(resultVertices);

    if (DEBUG_GEOMETRY) console.log('[fillet] success, faces:', faces.length);

    return {
      ...obj,
      id: uuid(),
      vertices: resultVertices,
      normals: resultNormals.length > 0 ? resultNormals : resultVertices,
      faces,
    };
  } catch (error) {
    if (DEBUG_GEOMETRY) console.error('[fillet] operation failed:', error);
    return obj;
  }
}

function buildFilletSolid(vertices: number[], edge: Edge, radius: number, segments: number): THREE.BufferGeometry | null {
  const n0 = new THREE.Vector3(...edge.face0.normal).normalize();
  const n1 = new THREE.Vector3(...edge.face1.normal).normalize();

  if (edge.triIndices0.length === 0 || edge.triIndices1.length === 0) return null;
  const perp0 = getInFacePerp(vertices, edge.triIndices0[0], n0, edge.v0, edge.v1);
  const perp1 = getInFacePerp(vertices, edge.triIndices1[0], n1, edge.v0, edge.v1);

  // Convex/concave classification
  const avgNormal = n0.clone().add(n1).normalize();
  const bisector = perp0.clone().add(perp1).normalize();
  const isConvex = bisector.dot(avgNormal) > 0;
  const sign = isConvex ? -1 : 1;

  if (DEBUG_GEOMETRY) console.log('[fillet]', isConvex ? 'CONVEX' : 'CONCAVE', 'radius:', radius);

  // Generate quarter-cylinder arc
  const arcPoints0: THREE.Vector3[] = [];
  const arcPoints1: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dir = perp0.clone().multiplyScalar(cos).add(perp1.clone().multiplyScalar(sin)).normalize();
    arcPoints0.push(edge.v0.clone().addScaledVector(dir, sign * radius));
    arcPoints1.push(edge.v1.clone().addScaledVector(dir, sign * radius));
  }

  const positions: number[] = [];

  // Cylindrical surface
  for (let i = 0; i < segments; i++) {
    addQuad(positions, arcPoints0[i], arcPoints1[i], arcPoints1[i + 1], arcPoints0[i + 1]);
  }

  const a0 = edge.v0.clone();
  const a1 = edge.v1.clone();

  // Flat sides
  addQuad(positions, a0, a1, arcPoints1[0], arcPoints0[0]);
  addQuad(positions, a0, arcPoints0[segments], arcPoints1[segments], a1);

  // End caps
  for (let i = 0; i < segments; i++) {
    addTriangle(positions, a0, arcPoints0[i], arcPoints0[i + 1]);
    addTriangle(positions, a1, arcPoints1[i + 1], arcPoints1[i]);
  }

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

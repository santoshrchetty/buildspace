/**
 * Chamfer operation — cuts an edge with a triangular prism via CSG subtraction.
 */
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { bvhSubtract } from '../bvhCsg';
import { buildFaceGroups } from '../faceGroups';
import { getInFacePerp } from './edgeDetection';
import type { Edge } from './edgeDetection';
import type { CSGObject } from '@/types';

/**
 * Apply chamfer to an edge. Returns a new CSGObject with the edge cut.
 */
export function applyChamferToEdge(obj: CSGObject, edge: Edge, distance: number): CSGObject {
  const sourceGeo = new THREE.BufferGeometry();
  sourceGeo.setAttribute('position', new THREE.Float32BufferAttribute(obj.vertices, 3));
  sourceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(obj.normals, 3));
  sourceGeo.computeVertexNormals();

  const chamferGeo = buildChamferSolid(obj.vertices, edge, distance);
  if (!chamferGeo) return obj;

  try {
    const resultGeo = bvhSubtract(sourceGeo, new THREE.Matrix4(), chamferGeo, new THREE.Matrix4());
    const posAttr = resultGeo.getAttribute('position');
    const normAttr = resultGeo.getAttribute('normal');

    if (!posAttr || posAttr.count === 0) return obj;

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
  } catch {
    return obj;
  }
}

function buildChamferSolid(vertices: number[], edge: Edge, distance: number): THREE.BufferGeometry | null {
  const n0 = new THREE.Vector3(...edge.face0.normal).normalize();
  const n1 = new THREE.Vector3(...edge.face1.normal).normalize();

  if (edge.triIndices0.length === 0 || edge.triIndices1.length === 0) return null;
  const perp0 = getInFacePerp(vertices, edge.triIndices0[0], n0, edge.v0, edge.v1);
  const perp1 = getInFacePerp(vertices, edge.triIndices1[0], n1, edge.v0, edge.v1);

  const a0 = edge.v0.clone();
  const a1 = edge.v1.clone();
  const b0 = edge.v0.clone().addScaledVector(perp0, distance);
  const b1 = edge.v1.clone().addScaledVector(perp0, distance);
  const c0 = edge.v0.clone().addScaledVector(perp1, distance);
  const c1 = edge.v1.clone().addScaledVector(perp1, distance);

  const positions: number[] = [];
  addQuad(positions, a0, a1, b1, b0);
  addQuad(positions, a0, c0, c1, a1);
  addQuad(positions, b0, b1, c1, c0);
  addTriangle(positions, a0, b0, c0);
  addTriangle(positions, a1, c1, b1);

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

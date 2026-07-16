/**
 * Convert scene objects to CSGObject (world-space geometry).
 * Profile planes are consumed as metadata — never inferred from vertices.
 */
import * as THREE from 'three';
import { buildFaceGroups } from '../faceGroups';
import {
  getProfilePlane,
  resolveWorldVertices,
  buildShapeFromPlane,
  buildCircleShapeFromPlane,
  planeToWorldMatrix,
} from '../sketchPlane';
import type { CSGObject, ObjectType, PrimitiveObject, ProfileObject } from '@/types';

/**
 * Convert any solid object type to a CSGObject.
 * Returns null for non-solid types (wall, floor, furniture, opening).
 * All output vertices are in world coordinates.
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
    if (p.extrudeHeight <= 0) return null;
    geo = buildProfileGeometry(p);
    if (!geo) return null;
  } else {
    return null;
  }

  // Primitives need their object transform applied; profiles are already world-space.
  if (obj.type !== 'profile') {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...obj.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...obj.rotation)),
      new THREE.Vector3(...obj.scale)
    );
    geo.applyMatrix4(matrix);
  }
  geo.computeVertexNormals();

  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  nonIndexed.computeVertexNormals();

  const posArr = Array.from(nonIndexed.getAttribute('position').array as Float32Array);
  const normArr = Array.from(nonIndexed.getAttribute('normal').array as Float32Array);
  if (posArr.length === 0) return null;

  const faces = buildFaceGroups(posArr);
  if (!faces || faces.length === 0) return null;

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

/**
 * Build world-space ExtrudeGeometry for a profile using stored plane metadata.
 */
function buildProfileGeometry(p: ProfileObject): THREE.BufferGeometry | null {
  const plane = getProfilePlane(p);
  const dir = p.extrudeDirection ?? 1;
  let shape: THREE.Shape | null = null;

  if (p.shape === 'circle') {
    if (!p.radius) return null;
    const center: [number, number, number] = p.verticesWorld
      ? [plane.origin[0], plane.origin[1], plane.origin[2]]
      : p.position;
    shape = buildCircleShapeFromPlane(center, p.radius, plane, p.segments || 32);
  } else {
    const verts = resolveWorldVertices(p);
    if (!verts || verts.length < 3) return null;
    shape = buildShapeFromPlane(verts, plane);
  }

  if (!shape) return null;

  const geo = new THREE.ExtrudeGeometry(shape, { depth: p.extrudeHeight, bevelEnabled: false });

  // Build world transform from plane basis vectors
  if (dir === -1) {
    // Extrude against normal: flip Z basis and shift origin
    const xAxis = new THREE.Vector3(...plane.xAxis);
    const yAxis = new THREE.Vector3(...plane.yAxis);
    const normal = new THREE.Vector3(...plane.normal).negate();
    const origin = new THREE.Vector3(...plane.origin).addScaledVector(
      new THREE.Vector3(...plane.normal), -p.extrudeHeight
    );
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, normal);
    m.setPosition(origin);
    geo.applyMatrix4(m);
  } else {
    geo.applyMatrix4(planeToWorldMatrix(plane));
  }

  return geo;
}

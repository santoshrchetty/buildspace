/**
 * BVH-CSG wrapper for fast and reliable boolean operations
 */
import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION, ADDITION, INTERSECTION } from 'three-bvh-csg';

const evaluator = new Evaluator();
// Our procedural geometry has no UV attribute; restrict to what we actually have
// to prevent Evaluator crashing on aAttr.array when uv is missing
evaluator.attributes = [ 'position', 'normal' ];

// Shared material instance — CSG doesn't use material properties
const _sharedMaterial = new THREE.MeshStandardMaterial();

function validateGeometry(name: string, geo: THREE.BufferGeometry): void {
  const pos = geo.attributes.position;
  if (!pos) throw new Error(`${name} missing position attribute`);
  if (!pos.array || pos.count === 0) throw new Error(`${name} has empty position buffer`);
  const arr = pos.array as Float32Array;
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) throw new Error(`${name} contains NaN/Inf in position buffer`);
  }
}

function validateMatrix(matrix: THREE.Matrix4, name: string): void {
  for (const e of matrix.elements) {
    if (!Number.isFinite(e)) throw new Error(`${name} contains invalid matrix values`);
  }
}

/**
 * Assert that a matrix is identity — catches cases where geometry
 * hasn't been pre-transformed to world coordinates.
 * Only warns in development; does not throw.
 */
function assertWorldSpace(matrix: THREE.Matrix4, label: string): void {
  if (process.env.NODE_ENV === 'production') return;
  const e = matrix.elements;
  const isIdentity =
    e[0] === 1 && e[5] === 1 && e[10] === 1 && e[15] === 1 &&
    e[12] === 0 && e[13] === 0 && e[14] === 0 &&
    e[1] === 0 && e[2] === 0 && e[3] === 0 &&
    e[4] === 0 && e[6] === 0 && e[7] === 0 &&
    e[8] === 0 && e[9] === 0 && e[11] === 0;
  if (!isIdentity) {
    console.warn(`[bvhCsg] ${label} has non-identity matrix. Geometry should be in world space.`);
  }
}

function makeBrush(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): Brush {
  const clean = geo.clone();
  const prepared = clean.index !== null ? clean.toNonIndexed() : clean;
  prepared.computeVertexNormals();
  const brush = new Brush(prepared, _sharedMaterial);
  brush.applyMatrix4(matrix);
  brush.updateMatrixWorld(true);
  brush.prepareGeometry();
  return brush;
}

function evaluate(geomA: THREE.BufferGeometry, matrixA: THREE.Matrix4, geomB: THREE.BufferGeometry, matrixB: THREE.Matrix4, op: number): THREE.BufferGeometry {
  validateGeometry('geomA', geomA);
  validateGeometry('geomB', geomB);
  validateMatrix(matrixA, 'matrixA');
  validateMatrix(matrixB, 'matrixB');
  assertWorldSpace(matrixA, 'matrixA');
  assertWorldSpace(matrixB, 'matrixB');
  const result = evaluator.evaluate(makeBrush(geomA, matrixA), makeBrush(geomB, matrixB), op);
  if (!result?.geometry) throw new Error('BVH-CSG evaluate returned no geometry');
  return result.geometry.index !== null ? result.geometry.toNonIndexed() : result.geometry;
}

export function bvhSubtract(
  geomA: THREE.BufferGeometry,
  matrixA: THREE.Matrix4,
  geomB: THREE.BufferGeometry,
  matrixB: THREE.Matrix4
): THREE.BufferGeometry {
  return evaluate(geomA, matrixA, geomB, matrixB, SUBTRACTION);
}

export function bvhUnion(
  geomA: THREE.BufferGeometry,
  matrixA: THREE.Matrix4,
  geomB: THREE.BufferGeometry,
  matrixB: THREE.Matrix4
): THREE.BufferGeometry {
  return evaluate(geomA, matrixA, geomB, matrixB, ADDITION);
}

export function bvhIntersect(
  geomA: THREE.BufferGeometry,
  matrixA: THREE.Matrix4,
  geomB: THREE.BufferGeometry,
  matrixB: THREE.Matrix4
): THREE.BufferGeometry {
  return evaluate(geomA, matrixA, geomB, matrixB, INTERSECTION);
}

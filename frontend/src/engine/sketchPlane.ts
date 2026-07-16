/**
 * Shared sketch plane utilities.
 * Converts between PlaneType metadata and SketchPlane, projects world vertices
 * to 2D for THREE.Shape construction, and builds world-space transform matrices.
 *
 * Architecture:
 * - SketchPlane is immutable (readonly interface)
 * - PlaneTransform caches forward/inverse matrices per plane instance
 * - planeFromVertices uses Newell's method for robust normal computation
 * - getProfilePlane infers once and stores back on the object
 */
import * as THREE from 'three';
import type { SketchPlane, ProfileObject } from '@/types';
// PlaneType is defined here to avoid circular dependency with store
export type PlaneType = 'xy' | 'xz' | 'yz';

// ─── PlaneTransform: cached coordinate system ────────────────────────────────

const _transformCache = new WeakMap<SketchPlane, PlaneTransform>();

/**
 * Encapsulates cached forward and inverse matrices for a SketchPlane.
 * Use `getTransform(plane)` to obtain (creates once, caches thereafter).
 */
export class PlaneTransform {
  readonly worldMatrix: THREE.Matrix4;
  readonly inverseMatrix: THREE.Matrix4;
  private static _scratch = new THREE.Vector3();

  constructor(plane: SketchPlane) {
    const xAxis = new THREE.Vector3(plane.xAxis[0], plane.xAxis[1], plane.xAxis[2]);
    const yAxis = new THREE.Vector3(plane.yAxis[0], plane.yAxis[1], plane.yAxis[2]);
    const normal = new THREE.Vector3(plane.normal[0], plane.normal[1], plane.normal[2]);
    this.worldMatrix = new THREE.Matrix4().makeBasis(xAxis, yAxis, normal);
    this.worldMatrix.setPosition(plane.origin[0], plane.origin[1], plane.origin[2]);
    this.inverseMatrix = this.worldMatrix.clone().invert();
  }

  localToWorld(u: number, v: number, w = 0): [number, number, number] {
    const s = PlaneTransform._scratch.set(u, v, w).applyMatrix4(this.worldMatrix);
    return [s.x, s.y, s.z];
  }

  worldToLocal(x: number, y: number, z: number): [number, number] {
    const s = PlaneTransform._scratch.set(x, y, z).applyMatrix4(this.inverseMatrix);
    return [s.x, s.y];
  }
}

/** Get or create a cached PlaneTransform for the given plane. */
export function getTransform(plane: SketchPlane): PlaneTransform {
  let t = _transformCache.get(plane);
  if (!t) {
    t = new PlaneTransform(plane);
    _transformCache.set(plane, t);
  }
  return t;
}

// ─── Plane construction ──────────────────────────────────────────────────────

/**
 * Build a SketchPlane from the drawing plane type and offset.
 */
export function planeFromType(type: PlaneType, offset: number): SketchPlane {
  switch (type) {
    case 'xy': // ground plane, normal = +Y
      return Object.freeze({ origin: [0, offset, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] } as SketchPlane);
    case 'xz': // front plane, normal = +Z
      return Object.freeze({ origin: [0, 0, offset], normal: [0, 0, 1], xAxis: [1, 0, 0], yAxis: [0, 1, 0] } as SketchPlane);
    case 'yz': // side plane, normal = +X
      return Object.freeze({ origin: [offset, 0, 0], normal: [1, 0, 0], xAxis: [0, 0, 1], yAxis: [0, 1, 0] } as SketchPlane);
  }
}

/**
 * Compute a SketchPlane from 3+ world-space vertices using Newell's method.
 * More robust than cross-product of first two edges for large/noisy polygons.
 */
export function planeFromVertices(pts: [number, number, number][]): SketchPlane {
  const n = pts.length;
  // Newell's method: accumulate normal from all edge pairs
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    nx += (cur[1] - next[1]) * (cur[2] + next[2]);
    ny += (cur[2] - next[2]) * (cur[0] + next[0]);
    nz += (cur[0] - next[0]) * (cur[1] + next[1]);
  }

  let len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (len < 1e-10) {
    // Degenerate: fall back to first non-collinear triple
    nx = 0; ny = 1; nz = 0; len = 1;
  }
  nx /= len; ny /= len; nz /= len;

  // Origin = centroid
  let ox = 0, oy = 0, oz = 0;
  for (let i = 0; i < n; i++) { ox += pts[i][0]; oy += pts[i][1]; oz += pts[i][2]; }
  ox /= n; oy /= n; oz /= n;

  // Build orthonormal basis: xAxis from first edge projected onto plane
  const e1x = pts[1][0] - pts[0][0];
  const e1y = pts[1][1] - pts[0][1];
  const e1z = pts[1][2] - pts[0][2];
  // Remove normal component
  const dot = e1x * nx + e1y * ny + e1z * nz;
  let xx = e1x - dot * nx, xy = e1y - dot * ny, xz = e1z - dot * nz;
  let xLen = Math.sqrt(xx * xx + xy * xy + xz * xz);
  if (xLen < 1e-10) {
    // Edge parallel to normal — use cross(n, Z) with Y fallback
    xx = ny * 0 - nz * 1; xy = nz * 0 - nx * 0; xz = nx * 1 - ny * 0; // cross(n, [0,0,1])
    xLen = Math.sqrt(xx * xx + xy * xy + xz * xz);
    if (xLen < 1e-10) {
      xx = ny * 1 - nz * 0; xy = nz * 0 - nx * 1; xz = nx * 0 - ny * 0; // cross(n, [0,1,0])
      xLen = Math.sqrt(xx * xx + xy * xy + xz * xz);
    }
  }
  xx /= xLen; xy /= xLen; xz /= xLen;

  // yAxis = cross(normal, xAxis), normalize for robustness
  let yx = ny * xz - nz * xy;
  let yy = nz * xx - nx * xz;
  let yz = nx * xy - ny * xx;
  const yLen = Math.sqrt(yx * yx + yy * yy + yz * yz);
  if (yLen > 1e-10) { yx /= yLen; yy /= yLen; yz /= yLen; }

  return Object.freeze({
    origin: [ox, oy, oz],
    normal: [nx, ny, nz],
    xAxis: [xx, xy, xz],
    yAxis: [yx, yy, yz],
  } as SketchPlane);
}

// ─── UV ↔ World transforms ──────────────────────────────────────────────────

/**
 * Convert a 2D point (u, v) on a sketch plane to world coordinates.
 * Uses cached matrix internally.
 */
export function uvToWorld(u: number, v: number, plane: SketchPlane): [number, number, number] {
  return getTransform(plane).localToWorld(u, v);
}

/**
 * Project a world-space point onto a sketch plane, returning (u, v).
 * Uses cached inverse matrix internally.
 */
export function worldToUV(world: [number, number, number] | readonly [number, number, number], plane: SketchPlane): [number, number] {
  return getTransform(plane).worldToLocal(world[0], world[1], world[2]);
}

/**
 * Build a Matrix4 that transforms from local 2D shape space to world space.
 * Returns the cached matrix — do NOT mutate the result.
 * For a mutable copy, use `planeToWorldMatrix(plane).clone()`.
 */
export function planeToWorldMatrix(plane: SketchPlane): THREE.Matrix4 {
  return getTransform(plane).worldMatrix;
}

// ─── Profile plane resolution ────────────────────────────────────────────────

/**
 * Resolve the sketch plane for a profile.
 * Priority: stored plane > inferred from verticesWorld > legacy fallback from rotation.
 * Pure function — does not mutate the profile. Caller should persist the result
 * via store update if caching is desired.
 */
export function getProfilePlane(p: ProfileObject): SketchPlane {
  if (p.plane) return p.plane;
  return inferProfilePlane(p);
}

/**
 * Infer a SketchPlane from profile geometry (verticesWorld or rotation).
 * Separated so callers can explicitly persist the result.
 */
export function inferProfilePlane(p: ProfileObject): SketchPlane {
  if (p.verticesWorld && p.verticesWorld.length >= 3) {
    return planeFromVertices(p.verticesWorld);
  }
  const rx = p.rotation[0], ry = p.rotation[1];
  if (Math.abs(rx - Math.PI / 2) < 0.01 && Math.abs(ry - Math.PI / 2) < 0.01) {
    return Object.freeze({ origin: p.position, normal: [1, 0, 0], xAxis: [0, 0, 1], yAxis: [0, 1, 0] } as SketchPlane);
  }
  if (Math.abs(rx - Math.PI / 2) < 0.01) {
    return Object.freeze({ origin: p.position, normal: [0, 0, 1], xAxis: [1, 0, 0], yAxis: [0, 1, 0] } as SketchPlane);
  }
  return Object.freeze({ origin: p.position, normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] } as SketchPlane);
}

// ─── World vertex resolution ─────────────────────────────────────────────────

/**
 * Get world-space vertices for a profile, resolving from verticesWorld, points3d, or points.
 */
export function resolveWorldVertices(p: ProfileObject): [number, number, number][] | null {
  if (p.verticesWorld && p.verticesWorld.length >= 3) return p.verticesWorld;
  if (p.points3d && p.points3d.length >= 3) return p.points3d;

  if (p.points && p.points.length >= 3) {
    const plane = getProfilePlane(p);
    return p.points.map(([u, v]) => uvToWorld(u, v, plane));
  }

  return null;
}

// ─── Shape building ──────────────────────────────────────────────────────────

/**
 * Build a THREE.Shape by projecting world vertices onto the profile's sketch plane.
 * This is the single canonical way to get a 2D shape for extrusion.
 */
export function buildShapeFromPlane(vertices: [number, number, number][], plane: SketchPlane): THREE.Shape {
  const t = getTransform(plane);
  const shape = new THREE.Shape();
  const [u0, v0] = t.worldToLocal(vertices[0][0], vertices[0][1], vertices[0][2]);
  shape.moveTo(u0, v0);
  for (let i = 1; i < vertices.length; i++) {
    const [u, v] = t.worldToLocal(vertices[i][0], vertices[i][1], vertices[i][2]);
    shape.lineTo(u, v);
  }
  shape.closePath();
  return shape;
}

/**
 * Build a THREE.Shape for a circle defined by world center, normal, and radius.
 */
export function buildCircleShapeFromPlane(
  center: [number, number, number],
  radius: number,
  plane: SketchPlane,
  segments = 32
): THREE.Shape {
  const t = getTransform(plane);
  const [cu, cv] = t.worldToLocal(center[0], center[1], center[2]);
  const shape = new THREE.Shape();
  shape.moveTo(cu + radius, cv);
  for (let i = 1; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    shape.lineTo(cu + Math.cos(angle) * radius, cv + Math.sin(angle) * radius);
  }
  shape.closePath();
  return shape;
}

/**
 * Unified shape builder from a Profile2D (future direction).
 * Tessellates edges into UV points and builds a THREE.Shape.
 * Falls back to buildShapeFromPlane for vertex-only profiles.
 */
export function buildShape(vertices: [number, number, number][], plane: SketchPlane): THREE.Shape {
  return buildShapeFromPlane(vertices, plane);
}

// ─── Axis labels ─────────────────────────────────────────────────────────────

/**
 * Get human-readable axis labels for a sketch plane's U and V directions.
 * For standard planes returns world axis names; for arbitrary planes returns "U"/"V".
 */
export function getPlaneAxisLabels(plane: SketchPlane): { u: string; v: string } {
  const ax = (v: readonly [number, number, number]) => {
    if (Math.abs(v[0]) > 0.99) return 'X';
    if (Math.abs(v[1]) > 0.99) return 'Y';
    if (Math.abs(v[2]) > 0.99) return 'Z';
    return null;
  };
  return { u: ax(plane.xAxis) ?? 'U', v: ax(plane.yAxis) ?? 'V' };
}

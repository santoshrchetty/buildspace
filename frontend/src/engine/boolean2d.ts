/**
 * 2D Boolean operations for flat profiles on any sketch plane.
 * Uses polygon-clipping library for union/difference/intersection.
 *
 * Pipeline:
 *   verticesWorld → project to sketch plane → polygon-clipping → back to world
 *
 * The boolean library operates in 2D plane-local coordinates.
 * This module handles the world ↔ plane conversion.
 */
import polygonClipping from 'polygon-clipping';
import type { ProfileObject, SketchPlane } from '@/types';
import { getProfilePlane, resolveWorldVertices, worldToUV, uvToWorld } from './sketchPlane';

type Pair = [number, number];
type Ring = Pair[];
type Polygon = Ring[];
type MultiPolygon = Polygon[];

// ─── Public types ─────────────────────────────────────────────────────────────

export interface Boolean2DResult {
  outerLoop: [number, number][];
  holes: [number, number][][];
}

export interface Boolean2DWorldResult {
  outerLoopWorld: [number, number, number][];
  holesWorld: [number, number, number][][];
  plane: SketchPlane;
}

// ─── Profile → Polygon conversion ────────────────────────────────────────────

/**
 * Convert a profile to a 2D polygon in its sketch plane coordinate system.
 * Uses verticesWorld as the authoritative geometry source.
 */
export function profileToPlanePolygon(obj: ProfileObject): { polygon: MultiPolygon; plane: SketchPlane } | null {
  const plane = getProfilePlane(obj);
  const worldVerts = resolveProfileWorldVerts(obj);
  if (!worldVerts || worldVerts.length < 3) return null;

  const ring: Ring = worldVerts.map(v => worldToUV(v, plane));
  return { polygon: [[ring]], plane };
}

/**
 * @deprecated Use profileToPlanePolygon() instead.
 * Legacy wrapper that returns XZ-projected polygon for backward compat.
 */
export function profileToPolygon(obj: ProfileObject): MultiPolygon | null {
  const result = profileToPlanePolygon(obj);
  if (!result) return null;
  return result.polygon;
}

// ─── Boolean operations (plane-local) ─────────────────────────────────────────

/**
 * Perform 2D difference: subject - clip.
 * Returns plane-local results.
 */
export function boolean2DDifference(subject: MultiPolygon, clip: MultiPolygon): Boolean2DResult[] {
  const result = polygonClipping.difference(subject, clip);
  return multiPolygonToResults(result);
}

/**
 * Perform 2D union: subject + clip.
 */
export function boolean2DUnion(subject: MultiPolygon, clip: MultiPolygon): Boolean2DResult[] {
  const result = polygonClipping.union(subject, clip);
  return multiPolygonToResults(result);
}

/**
 * Perform 2D intersection: subject ∩ clip.
 */
export function boolean2DIntersection(subject: MultiPolygon, clip: MultiPolygon): Boolean2DResult[] {
  const result = polygonClipping.intersection(subject, clip);
  return multiPolygonToResults(result);
}

// ─── World-space boolean operations ───────────────────────────────────────────

/**
 * Boolean difference returning world-space vertices.
 * Both profiles must lie on the same (or parallel) sketch plane.
 * Uses the subject's plane as the reference.
 */
export function booleanDifferenceWorld(
  subject: ProfileObject,
  clip: ProfileObject,
): Boolean2DWorldResult[] {
  const subData = profileToPlanePolygon(subject);
  if (!subData) return [];
  const plane = subData.plane;

  const clipVerts = resolveProfileWorldVerts(clip);
  if (!clipVerts || clipVerts.length < 3) return [];
  const clipRing: Ring = clipVerts.map(v => worldToUV(v, plane));
  const clipPoly: MultiPolygon = [[clipRing]];

  const results = boolean2DDifference(subData.polygon, clipPoly);
  return results.map(r => planeResultToWorld(r, plane));
}

/**
 * Boolean union returning world-space vertices.
 */
export function booleanUnionWorld(
  subject: ProfileObject,
  clip: ProfileObject,
): Boolean2DWorldResult[] {
  const subData = profileToPlanePolygon(subject);
  if (!subData) return [];
  const plane = subData.plane;

  const clipVerts = resolveProfileWorldVerts(clip);
  if (!clipVerts || clipVerts.length < 3) return [];
  const clipRing: Ring = clipVerts.map(v => worldToUV(v, plane));
  const clipPoly: MultiPolygon = [[clipRing]];

  const results = boolean2DUnion(subData.polygon, clipPoly);
  return results.map(r => planeResultToWorld(r, plane));
}

/**
 * Boolean intersection returning world-space vertices.
 */
export function booleanIntersectionWorld(
  subject: ProfileObject,
  clip: ProfileObject,
): Boolean2DWorldResult[] {
  const subData = profileToPlanePolygon(subject);
  if (!subData) return [];
  const plane = subData.plane;

  const clipVerts = resolveProfileWorldVerts(clip);
  if (!clipVerts || clipVerts.length < 3) return [];
  const clipRing: Ring = clipVerts.map(v => worldToUV(v, plane));
  const clipPoly: MultiPolygon = [[clipRing]];

  const results = boolean2DIntersection(subData.polygon, clipPoly);
  return results.map(r => planeResultToWorld(r, plane));
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Convert a plane-local Boolean2DResult to world coordinates. */
function planeResultToWorld(result: Boolean2DResult, plane: SketchPlane): Boolean2DWorldResult {
  return {
    outerLoopWorld: result.outerLoop.map(uv => uvToWorld(uv[0], uv[1], plane)),
    holesWorld: result.holes.map(hole => hole.map(uv => uvToWorld(uv[0], uv[1], plane))),
    plane,
  };
}

/**
 * Resolve world vertices for a profile for boolean operations.
 * Priority: verticesWorld > points3d > circle generation > legacy points.
 */
function resolveProfileWorldVerts(obj: ProfileObject): [number, number, number][] | null {
  const verts = resolveWorldVertices(obj);
  if (verts && verts.length >= 3) return verts;

  // Circle: generate boundary from plane metadata
  if (obj.shape === 'circle' && obj.radius) {
    const plane = getProfilePlane(obj);
    const segs = obj.segments || 32;
    const pts: [number, number, number][] = [];
    for (let i = 0; i < segs; i++) {
      const angle = (i / segs) * Math.PI * 2;
      const u = Math.cos(angle) * obj.radius;
      const v = Math.sin(angle) * obj.radius;
      pts.push(uvToWorld(u, v, plane));
    }
    return pts;
  }

  // Arc: generate boundary from plane metadata
  if (obj.shape === 'arc' && obj.radius) {
    const plane = getProfilePlane(obj);
    const segs = obj.segments || 32;
    const sweep = obj.arcAngle || Math.PI;
    const startAngle = (obj as any).startAngle || 0;
    const pts: [number, number, number][] = [uvToWorld(0, 0, plane)];
    for (let i = 0; i <= segs; i++) {
      const angle = startAngle + (i / segs) * sweep;
      pts.push(uvToWorld(Math.cos(angle) * obj.radius, Math.sin(angle) * obj.radius, plane));
    }
    return pts;
  }

  return null;
}

function multiPolygonToResults(mp: MultiPolygon): Boolean2DResult[] {
  return mp.map(polygon => {
    const outerLoop = polygon[0] as [number, number][];
    const holes = polygon.slice(1) as [number, number][][];
    return { outerLoop, holes };
  });
}

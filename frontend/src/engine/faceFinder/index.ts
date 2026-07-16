/**
 * Face Finder — detects closed regions formed by intersecting geometry
 * on a given SketchPlane.
 *
 * Pipeline:
 *   World Geometry → SketchPlane projection → Planar edge graph
 *   → Intersection splitting → Cycle tracing → Face detection
 *   → World-space face (via same SketchPlane)
 */

export type { PlanarEdge } from './collectEdges';
export { collectPlanarEdges } from './collectEdges';
export { splitAtIntersections } from './splitEdges';
export { traceEnclosingFace, polygonKey } from './planarGraph';

import type { ObjectType, SketchPlane, ProfileObject } from '@/types';
import { worldToUV, uvToWorld, getProfilePlane } from '../sketchPlane';
import { collectPlanarEdges, type Pt } from './collectEdges';
import { splitAtIntersections, type SplitEdge } from './splitEdges';
import { traceEnclosingFace, polygonKey } from './planarGraph';

// --- Public API ---

export interface FaceResult {
  /** Face vertices in UV space (on the sketch plane). */
  uv: Pt[];
  /** Face vertices in world space. */
  world: [number, number, number][];
}

/**
 * Find the smallest closed polygon surrounding a seed point on the given plane.
 * Returns null if no enclosing face found.
 */
export function findEnclosingFace(
  objects: ObjectType[],
  seedWorld: [number, number, number],
  plane: SketchPlane
): FaceResult | null {
  return findEnclosingFaceWithExtra(objects, [], seedWorld, plane);
}

/**
 * Like findEnclosingFace but also includes extra edges (e.g. newly drawn geometry)
 * that haven't been added to the scene yet.
 */
export function findEnclosingFaceWithExtra(
  objects: ObjectType[],
  extraEdgesWorld: [[number, number, number], [number, number, number]][],
  seedWorld: [number, number, number],
  plane: SketchPlane
): FaceResult | null {
  // 1. Collect edges projected to plane UV
  const planarEdges = collectPlanarEdges(objects, plane);
  const splitInput: SplitEdge[] = planarEdges.map(e => ({ a: e.aUV, b: e.bUV }));

  // Add extra edges
  for (const [wA, wB] of extraEdgesWorld) {
    splitInput.push({ a: worldToUV(wA, plane), b: worldToUV(wB, plane) });
  }

  if (splitInput.length === 0) return null;

  // 2. Split at intersections
  const split = splitAtIntersections(splitInput);
  if (split.length === 0) return null;

  // 3. Trace face
  const seedUV = worldToUV(seedWorld, plane);
  const faceUV = traceEnclosingFace(split, seedUV);
  if (!faceUV || faceUV.length < 3) return null;

  // 4. Convert back to world
  const world = faceUV.map(([u, v]) => uvToWorld(u, v, plane));

  return { uv: faceUV, world };
}

/**
 * After drawing a closed/open polygon, detect any new face regions formed.
 * Returns face polygons to create, deduplicated against existing closed profiles.
 */
export function tryAutoFace(
  objects: ObjectType[],
  newPointsWorld: [number, number, number][],
  closed: boolean,
  plane: SketchPlane
): FaceResult[] {
  const results: FaceResult[] = [];

  // Build extra edges from new polygon
  const extraEdges: [[number, number, number], [number, number, number]][] = [];
  const count = closed ? newPointsWorld.length : newPointsWorld.length - 1;
  for (let i = 0; i < count; i++) {
    extraEdges.push([newPointsWorld[i], newPointsWorld[(i + 1) % newPointsWorld.length]]);
  }

  // Seed points: centroid + edge midpoints (in world space)
  const seeds: [number, number, number][] = [];
  const cx = newPointsWorld.reduce((s, p) => s + p[0], 0) / newPointsWorld.length;
  const cy = newPointsWorld.reduce((s, p) => s + p[1], 0) / newPointsWorld.length;
  const cz = newPointsWorld.reduce((s, p) => s + p[2], 0) / newPointsWorld.length;
  seeds.push([cx, cy, cz]);

  for (let i = 0; i < count; i++) {
    const a = newPointsWorld[i];
    const b = newPointsWorld[(i + 1) % newPointsWorld.length];
    seeds.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }

  // Existing closed polygon fingerprints for deduplication
  const existing = new Set<string>();
  for (const obj of objects) {
    if (obj.type !== 'profile') continue;
    const p = obj as ProfileObject;
    if (!p.closed || p.extrudeHeight > 0) continue;
    const verts = getExistingFaceUV(p, plane);
    if (verts) existing.add(polygonKey(verts));
  }

  const seen = new Set<string>();

  for (const seed of seeds) {
    const face = findEnclosingFaceWithExtra(objects, extraEdges, seed, plane);
    if (!face || face.uv.length < 3) continue;
    const key = polygonKey(face.uv);
    if (seen.has(key) || existing.has(key)) continue;
    seen.add(key);
    results.push(face);
  }

  return results;
}

// --- Legacy API (deprecated, for backward compat) ---

/**
 * @deprecated Use findEnclosingFace(objects, seedWorld, plane) instead.
 * Assumes XZ plane at y=0.
 */
export function findEnclosingFaceLegacy(objects: ObjectType[], seedPoint: [number, number]): [number, number][] | null {
  const plane: SketchPlane = { origin: [0, 0, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] };
  const seedWorld: [number, number, number] = [seedPoint[0], 0, seedPoint[1]];
  const result = findEnclosingFace(objects, seedWorld, plane);
  if (!result) return null;
  return result.uv;
}

// --- Helpers ---

function getExistingFaceUV(p: ProfileObject, plane: SketchPlane): Pt[] | null {
  if (p.verticesWorld && p.verticesWorld.length >= 3) {
    return p.verticesWorld.map(v => worldToUV(v, plane));
  }
  if (p.points && p.points.length >= 3) {
    const profPlane = getProfilePlane(p);
    return p.points.map(([u, v]) => {
      const w = uvToWorld(u, v, profPlane);
      return worldToUV(w, plane);
    });
  }
  return null;
}

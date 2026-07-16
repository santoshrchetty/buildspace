/**
 * Snap solver — the single entry point for all snapping.
 *
 * Flow:
 *   Mouse → World → UV → QuadTree query → Candidate providers → Rank → Best SnapResult
 *
 * This module never draws anything. It never reads React state.
 * Tools call `solve(request)` and get back a pure result.
 */
import { getSceneQuadTree } from '@/engine/quadTree';
import { worldToUV, uvToWorld } from '@/engine/sketchPlane';
import { findEndpointSnaps } from './endpointSnap';
import { findMidpointSnaps } from './midpointSnap';
import { findIntersectionSnaps } from './intersectionSnap';
import { findNearestSnaps } from './nearestSnap';
import { findCenterSnaps } from './centerSnap';
import { findGridSnap } from './gridSnap';
import { SnapType, SNAP_PRIORITY, type SnapRequest, type SnapResult, type SnapCandidate } from './snapTypes';

const SNAP_LABELS: Record<SnapType, string> = {
  [SnapType.Endpoint]: 'Endpoint',
  [SnapType.Intersection]: 'Intersection',
  [SnapType.Midpoint]: 'Midpoint',
  [SnapType.Center]: 'Center',
  [SnapType.Nearest]: 'On edge',
  [SnapType.Grid]: 'Grid',
  [SnapType.None]: '',
};

/**
 * Solve for the best snap candidate given a request.
 * Pure function — no side effects, no rendering, no state mutation.
 */
export function solve(req: SnapRequest): SnapResult {
  const { cursorWorld, plane, objects, radius, excludeIds, enabledTypes } = req;
  const cursorUV = worldToUV(cursorWorld, plane);
  const enabled = new Set(enabledTypes ?? SNAP_PRIORITY);

  // Query QuadTree for nearby segments
  const tree = getSceneQuadTree(objects, objects.length);
  const nearby = tree.queryRadius(cursorUV, radius);

  // Filter out excluded objects
  const segments = excludeIds?.length
    ? nearby.filter(s => !excludeIds.includes(s.objectId))
    : nearby;

  // Collect candidates from each provider
  const candidates: SnapCandidate[] = [];

  if (enabled.has(SnapType.Endpoint)) {
    candidates.push(...findEndpointSnaps(cursorUV, segments, radius));
  }
  if (enabled.has(SnapType.Intersection)) {
    candidates.push(...findIntersectionSnaps(cursorUV, segments, radius));
  }
  if (enabled.has(SnapType.Midpoint)) {
    candidates.push(...findMidpointSnaps(cursorUV, segments, radius));
  }
  if (enabled.has(SnapType.Center)) {
    candidates.push(...findCenterSnaps(cursorUV, objects, plane, radius, excludeIds));
  }
  if (enabled.has(SnapType.Nearest)) {
    candidates.push(...findNearestSnaps(cursorUV, segments, radius));
  }

  // Rank: by priority first, then by distance within same priority
  let best: SnapCandidate | null = null;
  let bestPriority = SNAP_PRIORITY.length;
  let bestDist = Infinity;

  for (const c of candidates) {
    const pri = SNAP_PRIORITY.indexOf(c.type);
    if (pri < bestPriority || (pri === bestPriority && c.distance < bestDist)) {
      best = c;
      bestPriority = pri;
      bestDist = c.distance;
    }
  }

  // Fallback to grid
  if (!best && enabled.has(SnapType.Grid)) {
    best = findGridSnap(cursorUV);
  }

  // No snap at all — return cursor position
  if (!best) {
    return {
      world: cursorWorld,
      uv: cursorUV,
      type: SnapType.None,
      distance: 0,
      label: '',
    };
  }

  // Use original world coordinate if provider supplied it; otherwise rebuild from UV.
  const world = best.world ?? uvToWorld(best.uv[0], best.uv[1], plane);

  return {
    world,
    uv: best.uv,
    type: best.type,
    distance: best.distance,
    objectId: best.objectId,
    edgeIndex: best.edgeIndex,
    label: SNAP_LABELS[best.type],
  };
}

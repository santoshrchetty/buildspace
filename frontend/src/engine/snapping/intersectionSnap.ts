/**
 * Intersection snap provider — finds pairwise segment intersections near cursor.
 * Only tests nearby segments (pre-filtered by QuadTree), so cost is O(k²) where k is small.
 */
import type { IndexedSegment } from '@/engine/quadTree';
import { SnapType, type SnapCandidate } from './snapTypes';

export function findIntersectionSnaps(
  cursorUV: [number, number],
  segments: IndexedSegment[],
  radius: number,
): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];

  for (let i = 0; i < segments.length; i++) {
    const s1 = segments[i];
    for (let j = i + 1; j < segments.length; j++) {
      const s2 = segments[j];
      // Skip edges from same object that share a vertex (adjacent edges always intersect at endpoint)
      if (s1.objectId === s2.objectId && Math.abs(s1.edgeIndex - s2.edgeIndex) <= 1) continue;

      const ix = segSegIntersect(s1.a, s1.b, s2.a, s2.b);
      if (!ix) continue;

      const dx = cursorUV[0] - ix[0], dy = cursorUV[1] - ix[1];
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < radius) {
        candidates.push({
          uv: ix,
          type: SnapType.Intersection,
          distance: d,
        });
      }
    }
  }

  return candidates;
}

function segSegIntersect(
  a1: [number, number], a2: [number, number],
  b1: [number, number], b2: [number, number],
): [number, number] | null {
  const dx1 = a2[0] - a1[0], dy1 = a2[1] - a1[1];
  const dx2 = b2[0] - b1[0], dy2 = b2[1] - b1[1];
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-10) return null;
  const t = ((b1[0] - a1[0]) * dy2 - (b1[1] - a1[1]) * dx2) / denom;
  const u = ((b1[0] - a1[0]) * dy1 - (b1[1] - a1[1]) * dx1) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a1[0] + dx1 * t, a1[1] + dy1 * t];
}

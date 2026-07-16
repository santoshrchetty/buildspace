/**
 * Midpoint snap provider — finds nearest edge midpoints.
 * Preserves original world coordinates when available.
 */
import type { IndexedSegment } from '@/engine/quadTree';
import { SnapType, type SnapCandidate } from './snapTypes';

export function findMidpointSnaps(
  cursorUV: [number, number],
  segments: IndexedSegment[],
  radius: number,
): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];

  for (const seg of segments) {
    // Skip zero-length (endpoint-only) segments
    if (seg.a[0] === seg.b[0] && seg.a[1] === seg.b[1]) continue;

    const mx = (seg.a[0] + seg.b[0]) / 2;
    const my = (seg.a[1] + seg.b[1]) / 2;
    const dx = cursorUV[0] - mx, dy = cursorUV[1] - my;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < radius) {
      const world: [number, number, number] | undefined = (seg.worldA && seg.worldB)
        ? [(seg.worldA[0] + seg.worldB[0]) / 2, (seg.worldA[1] + seg.worldB[1]) / 2, (seg.worldA[2] + seg.worldB[2]) / 2]
        : undefined;
      candidates.push({
        world,
        uv: [mx, my],
        type: SnapType.Midpoint,
        distance: d,
        objectId: seg.objectId,
        edgeIndex: seg.edgeIndex,
      });
    }
  }

  return candidates;
}

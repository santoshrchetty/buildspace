/**
 * Endpoint snap provider — finds nearest vertex endpoints.
 * Preserves original world coordinates for cross-plane snapping.
 */
import type { IndexedSegment } from '@/engine/quadTree';
import { SnapType, type SnapCandidate } from './snapTypes';

export function findEndpointSnaps(
  cursorUV: [number, number],
  segments: IndexedSegment[],
  radius: number,
): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];
  const seen = new Set<string>();

  for (const seg of segments) {
    const points: { uv: [number, number]; world?: [number, number, number] }[] = [
      { uv: seg.a, world: seg.worldA },
      { uv: seg.b, world: seg.worldB },
    ];

    for (const pt of points) {
      const key = `${seg.objectId}_${pt.uv[0].toFixed(4)}_${pt.uv[1].toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const d = dist(cursorUV, pt.uv);
      if (d < radius) {
        candidates.push({
          world: pt.world,
          uv: [pt.uv[0], pt.uv[1]],
          type: SnapType.Endpoint,
          distance: d,
          objectId: seg.objectId,
          edgeIndex: seg.edgeIndex,
        });
      }
    }
  }

  return candidates;
}

function dist(a: [number, number], b: [number, number]): number {
  const dx = a[0] - b[0], dy = a[1] - b[1];
  return Math.sqrt(dx * dx + dy * dy);
}

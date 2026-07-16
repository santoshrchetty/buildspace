/**
 * Nearest-on-edge snap provider — projects cursor onto the nearest edge segment.
 * Preserves original world coordinates via interpolation when available.
 */
import type { IndexedSegment } from '@/engine/quadTree';
import { SnapType, type SnapCandidate } from './snapTypes';

export function findNearestSnaps(
  cursorUV: [number, number],
  segments: IndexedSegment[],
  radius: number,
): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];

  for (const seg of segments) {
    // Skip zero-length (endpoint-only) segments
    if (seg.a[0] === seg.b[0] && seg.a[1] === seg.b[1]) continue;

    const { point: proj, t } = projectOntoSegment(cursorUV, seg.a, seg.b);
    const dx = cursorUV[0] - proj[0], dy = cursorUV[1] - proj[1];
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < radius) {
      const world: [number, number, number] | undefined = (seg.worldA && seg.worldB)
        ? [
            seg.worldA[0] + (seg.worldB[0] - seg.worldA[0]) * t,
            seg.worldA[1] + (seg.worldB[1] - seg.worldA[1]) * t,
            seg.worldA[2] + (seg.worldB[2] - seg.worldA[2]) * t,
          ]
        : undefined;
      candidates.push({
        world,
        uv: proj,
        type: SnapType.Nearest,
        distance: d,
        objectId: seg.objectId,
        edgeIndex: seg.edgeIndex,
      });
    }
  }

  return candidates;
}

function projectOntoSegment(p: [number, number], a: [number, number], b: [number, number]): { point: [number, number]; t: number } {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return { point: a, t: 0 };
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return { point: [a[0] + dx * t, a[1] + dy * t], t };
}

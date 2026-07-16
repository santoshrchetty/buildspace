/**
 * Center snap provider — finds circle/arc centers on the active plane.
 */
import type { ObjectType, ProfileObject, SketchPlane } from '@/types';
import { worldToUV } from '@/engine/sketchPlane';
import { SnapType, type SnapCandidate } from './snapTypes';

export function findCenterSnaps(
  cursorUV: [number, number],
  objects: ObjectType[],
  plane: SketchPlane,
  radius: number,
  excludeIds?: string[],
): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;
    if (excludeIds?.includes(obj.id)) continue;
    if (obj.type !== 'profile') continue;

    const p = obj as ProfileObject;
    if (p.shape !== 'circle' && p.shape !== 'arc') continue;

    // Circle/arc center is at the plane origin or profile position
    const center: [number, number, number] = p.plane
      ? [p.plane.origin[0], p.plane.origin[1], p.plane.origin[2]]
      : p.position;

    const uv = worldToUV(center, plane);
    const dx = cursorUV[0] - uv[0], dy = cursorUV[1] - uv[1];
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < radius) {
      candidates.push({
        world: center,
        uv,
        type: SnapType.Center,
        distance: d,
        objectId: obj.id,
      });
    }
  }

  return candidates;
}

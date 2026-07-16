/**
 * Grid snap provider — lowest priority fallback.
 * Snaps cursor UV to the nearest grid intersection.
 */
import { EDITOR } from '@/constants';
import { SnapType, type SnapCandidate } from './snapTypes';

export function findGridSnap(cursorUV: [number, number]): SnapCandidate {
  const s = EDITOR.SNAP_INCREMENT;
  const gu = Math.round(cursorUV[0] / s) * s;
  const gv = Math.round(cursorUV[1] / s) * s;
  const dx = cursorUV[0] - gu, dy = cursorUV[1] - gv;
  return {
    uv: [gu, gv],
    type: SnapType.Grid,
    distance: Math.sqrt(dx * dx + dy * dy),
  };
}

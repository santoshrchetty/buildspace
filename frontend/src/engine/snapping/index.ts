/**
 * Unified snapping engine.
 *
 * Usage:
 *   import { snap, SnapType } from '@/engine/snapping';
 *   const result = snap({ cursorWorld, plane, objects, radius: 0.5 });
 *   // result.world, result.uv, result.type, result.label
 */
export { solve as snap } from './snapSolver';
export { SnapType, SNAP_PRIORITY } from './snapTypes';
export type { SnapRequest, SnapResult, SnapCandidate } from './snapTypes';

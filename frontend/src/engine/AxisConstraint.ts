/**
 * AxisConstraint: Zero-allocation axis snapping with inferred parallel constraints.
 * Mutates a caller-owned output object to avoid GC pressure in hot paths.
 *
 * Supports arrow-key axis locking (SketchUp-style):
 *   Right arrow → lock Red (X)
 *   Left arrow  → lock Green (Y)
 *   Up arrow    → lock Blue (Z)
 *   Down arrow  → unlock
 *
 * Convention: Three.js native (X=right, Y=up, Z=depth).
 */

import { Vector3 } from 'three';

export interface AxisSnapResult {
  snappedPoint: Vector3;
  color: number | null;
}

/** Axis lock state set by arrow keys. null = no lock (auto-snap). */
export type AxisLock = 'x' | 'y' | 'z' | null;

const AXIS_THRESHOLD_RAD = (15 * Math.PI) / 180;

const _dir = new Vector3();
const _axisDir = new Vector3();

const GLOBAL_AXES = [
  { dir: new Vector3(1, 0, 0), color: 0xff3b30, lock: 'x' as AxisLock }, // Red = X (right)
  { dir: new Vector3(0, 1, 0), color: 0x34c759, lock: 'y' as AxisLock }, // Green = Y (up)
  { dir: new Vector3(0, 0, 1), color: 0x007aff, lock: 'z' as AxisLock }, // Blue = Z (depth)
];

/**
 * @param start - Confirmed origin of the segment being drawn.
 * @param rawMousePoint - Unconstrained 3D point from raycaster.
 * @param outResult - Pre-allocated result object; mutated in place (zero alloc).
 * @param inferredReferenceDir - Optional direction from an existing edge for parallel snap.
 * @param axisLock - If set, forces projection onto the specified axis regardless of angle.
 */
export function checkAxisSnap(
  start: Vector3,
  rawMousePoint: Vector3,
  outResult: AxisSnapResult,
  inferredReferenceDir: Vector3 | null = null,
  axisLock: AxisLock = null
): void {
  outResult.snappedPoint.copy(rawMousePoint);
  outResult.color = null;

  _dir.subVectors(rawMousePoint, start);
  const length = _dir.length();
  if (length < 1e-6) return;

  _dir.normalize();

  // Arrow-key forced lock — bypass angle threshold
  if (axisLock) {
    const locked = GLOBAL_AXES.find(a => a.lock === axisLock)!;
    const dot = _dir.dot(locked.dir);
    const projLen = dot * length;
    outResult.snappedPoint.copy(start).addScaledVector(locked.dir, projLen);
    outResult.color = locked.color;
    return;
  }

  let bestAngle = Infinity;
  let bestColor: number | null = null;
  _axisDir.set(0, 0, 0);

  for (let i = 0; i < GLOBAL_AXES.length; i++) {
    const axis = GLOBAL_AXES[i];
    const dot = _dir.dot(axis.dir);
    const angle = Math.acos(Math.min(Math.abs(dot), 1));
    if (angle < bestAngle) {
      bestAngle = angle;
      bestColor = axis.color;
      _axisDir.copy(axis.dir).multiplyScalar(dot >= 0 ? 1 : -1);
    }
  }

  // Inferred parallel constraint (magenta)
  if (inferredReferenceDir) {
    const dot = _dir.dot(inferredReferenceDir);
    const angle = Math.acos(Math.min(Math.abs(dot), 1));
    if (angle < bestAngle) {
      bestAngle = angle;
      bestColor = 0xaf52de;
      _axisDir.copy(inferredReferenceDir).multiplyScalar(dot >= 0 ? 1 : -1);
    }
  }

  if (bestAngle < AXIS_THRESHOLD_RAD) {
    const projLen = _dir.dot(_axisDir) * length;
    outResult.snappedPoint.copy(start).addScaledVector(_axisDir, projLen);
    outResult.color = bestColor;
  }
}

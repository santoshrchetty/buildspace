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
 *
 * Auto-snap uses SCREEN-SPACE angle comparison (like SketchUp):
 * Each world axis is projected through the camera to get its screen direction,
 * then the screen-space mouse delta is compared against each projected axis.
 * This means Z (depth) snaps correctly from iso/perspective views.
 */

import { Vector3, Vector2 } from 'three';

export interface AxisSnapResult {
  snappedPoint: Vector3;
  color: number | null;
}

/** Axis lock state set by arrow keys. null = no lock (auto-snap). */
export type AxisLock = 'x' | 'y' | 'z' | null;

const AXIS_THRESHOLD_RAD = (15 * Math.PI) / 180;

const _dir = new Vector3();
const _axisDir = new Vector3();
const _screenStart = new Vector2();
const _screenEnd = new Vector2();
const _screenAxis = new Vector2();
const _screenDelta = new Vector2();
const _proj = new Vector3();

const GLOBAL_AXES = [
  { dir: new Vector3(1, 0, 0), color: 0xff3b30, lock: 'x' as AxisLock },
  { dir: new Vector3(0, 1, 0), color: 0x34c759, lock: 'y' as AxisLock },
  { dir: new Vector3(0, 0, 1), color: 0x007aff, lock: 'z' as AxisLock },
];

function projectToScreen(world: Vector3, camera: any, out: Vector2): void {
  _proj.copy(world).project(camera);
  out.set(_proj.x, _proj.y);
}

/**
 * @param start - Confirmed origin of the segment being drawn.
 * @param rawMousePoint - Unconstrained 3D point from raycaster.
 * @param outResult - Pre-allocated result object; mutated in place (zero alloc).
 * @param inferredReferenceDir - Optional direction from an existing edge for parallel snap.
 * @param axisLock - If set, forces projection onto the specified axis regardless of angle.
 * @param camera - Camera for screen-space axis comparison (optional; falls back to world-space).
 */
export function checkAxisSnap(
  start: Vector3,
  rawMousePoint: Vector3,
  outResult: AxisSnapResult,
  inferredReferenceDir: Vector3 | null = null,
  axisLock: AxisLock = null,
  camera: any = null
): void {
  outResult.snappedPoint.copy(rawMousePoint);
  outResult.color = null;

  _dir.subVectors(rawMousePoint, start);
  const length = _dir.length();
  if (length < 1e-6) return;

  _dir.normalize();

  // Arrow-key forced lock — bypass angle threshold, always world-space projection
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

  if (camera) {
    // Screen-space comparison: project start and start+axis onto screen,
    // compare screen-space direction against screen-space mouse delta.
    projectToScreen(start, camera, _screenStart);
    projectToScreen(rawMousePoint, camera, _screenEnd);
    _screenDelta.subVectors(_screenEnd, _screenStart);
    const screenLen = _screenDelta.length();
    if (screenLen > 1e-6) _screenDelta.divideScalar(screenLen);

    for (let i = 0; i < GLOBAL_AXES.length; i++) {
      const axis = GLOBAL_AXES[i];
      // Project start+axis direction onto screen
      _proj.copy(start).addScaledVector(axis.dir, 1);
      projectToScreen(_proj, camera, _screenAxis);
      _screenAxis.subVectors(_screenAxis, _screenStart);
      const axisScreenLen = _screenAxis.length();
      if (axisScreenLen < 1e-6) continue; // axis points directly at camera
      _screenAxis.divideScalar(axisScreenLen);

      const dot = Math.abs(_screenDelta.dot(_screenAxis));
      const angle = Math.acos(Math.min(dot, 1));
      if (angle < bestAngle) {
        bestAngle = angle;
        bestColor = axis.color;
        // World-space projection for the snapped point
        const worldDot = _dir.dot(axis.dir);
        _axisDir.copy(axis.dir).multiplyScalar(worldDot >= 0 ? 1 : -1);
      }
    }
  } else {
    // Fallback: world-space comparison (ortho views where camera not passed)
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
  }

  // Inferred parallel constraint (magenta) — always world-space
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

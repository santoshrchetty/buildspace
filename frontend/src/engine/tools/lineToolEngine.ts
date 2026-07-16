/**
 * LineToolEngine — pure state machine for the 2-Line drawing tool.
 *
 * ZERO dependencies on React, React Three Fiber, or DOM.
 * Depends only on engine types and math utilities.
 *
 * Architecture:
 *   Input:  Tool receives events (pointerDown, pointerMove, keyDown) with world coords.
 *   Output: Tool emits state changes and commands (geometry to commit).
 *   The R3F wrapper reads state for rendering and dispatches commands to the store.
 *
 * Testable with plain unit tests — no browser, no canvas, no React.
 */

/** Minimal SketchPlane interface (avoids importing @/types which pulls in heavy deps). */
export interface SketchPlaneInput {
  origin: [number, number, number];
  normal: [number, number, number];
  xAxis: [number, number, number];
  yAxis: [number, number, number];
}

// ─── Types ───────────────────────────────────────────────────────────────────

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
/** World-space axis lock. X=red, Y=green (depth), Z=blue (up). */
export type AxisLock = 'x' | 'y' | 'z' | null;

export interface SnapInput {
  /** Snapped world position. */
  world: Vec3;
  /** Snap type label (for display). */
  label?: string;
  /** Whether this was a geometry snap (vs grid/plane). */
  isGeometrySnap: boolean;
}

/** Command emitted when a line segment should be committed. */
export interface CommitLineCommand {
  type: 'commit_line';
  from: Vec3;
  to: Vec3;
}

/** Command emitted when a point should be appended to an existing chain. */
export interface AppendPointCommand {
  type: 'append_point';
  point: Vec3;
}

export type ToolCommand = CommitLineCommand | AppendPointCommand;

/** Read-only state exposed to the renderer. */
export interface LineToolState {
  startWorld: Vec3 | null;
  previewWorld: Vec3 | null;
  axisLock: AxisLock;
  inferredAxis: AxisLock;
  chaining: boolean;
  typeBuffer: string;
  phase: 'idle' | 'drawing';
  /** The constrained preview direction unit vector (for axis line rendering). */
  axisDirection: Vec3 | null;
}

// ─── Engine ──────────────────────────────────────────────────────────────────

export class LineToolEngine {
  // State
  private _startWorld: Vec3 | null = null;
  private _previewWorld: Vec3 | null = null;
  private _axisLock: AxisLock = null;
  private _inferredAxis: AxisLock = null;
  private _chaining = false;
  private _typeBuffer = '';

  // Callback for emitting commands
  private _onCommand: ((cmd: ToolCommand) => void) | null = null;

  /** Subscribe to commands (geometry commits). */
  onCommand(cb: (cmd: ToolCommand) => void) {
    this._onCommand = cb;
  }

  /** Current read-only state for rendering. */
  get state(): LineToolState {
    return {
      startWorld: this._startWorld,
      previewWorld: this._previewWorld,
      axisLock: this._axisLock,
      inferredAxis: this._inferredAxis,
      chaining: this._chaining,
      typeBuffer: this._typeBuffer,
      phase: this._startWorld ? 'drawing' : 'idle',
      axisDirection: this._axisLock ? AXIS_DIR[this._axisLock] : null,
    };
  }

  /** Reset to initial state. */
  reset() {
    this._startWorld = null;
    this._previewWorld = null;
    this._axisLock = null;
    this._inferredAxis = null;
    this._chaining = false;
    this._typeBuffer = '';
  }

  /** Cycle through axis locks: null → x → y → z → null. */
  cycleAxisLock() {
    const order: (AxisLock)[] = [null, 'x', 'y', 'z'];
    const idx = order.indexOf(this._axisLock);
    this._axisLock = order[(idx + 1) % order.length];
  }

  // ─── Input handlers ──────────────────────────────────────────────────────

  /**
   * Handle a pointer click with a resolved snap result.
   * Returns true if state changed.
   */
  pointerDown(snap: SnapInput, plane: SketchPlaneInput): boolean {
    const w3d = this._resolveWorld(snap.world, plane);

    if (!this._startWorld) {
      this._startWorld = w3d;
      this._chaining = false;
      this._typeBuffer = '';
      return true;
    }

    // Reject zero-length segments
    if (dist3(w3d, this._startWorld) < 0.05) return false;

    this._emit({ type: this._chaining ? 'append_point' : 'commit_line', from: this._startWorld, to: w3d } as any);
    if (this._chaining) {
      this._onCommand?.({ type: 'append_point', point: w3d });
    } else {
      this._onCommand?.({ type: 'commit_line', from: this._startWorld, to: w3d });
    }

    this._startWorld = w3d;
    this._chaining = true;
    this._previewWorld = null;
    this._typeBuffer = '';
    return true;
  }

  /**
   * Handle pointer move with a resolved snap result.
   * Updates preview state.
   */
  pointerMove(snap: SnapInput, plane: SketchPlaneInput): boolean {
    if (!this._startWorld) return false;

    const w3d = this._resolveWorld(snap.world, plane);
    this._previewWorld = w3d;

    // Infer dominant world axis from delta
    this._inferredAxis = inferWorldAxis(
      w3d[0] - this._startWorld[0],
      w3d[1] - this._startWorld[1],
      w3d[2] - this._startWorld[2],
    );

    return true;
  }

  /**
   * Handle a confirmed first point (from prompt or programmatic input).
   */
  setStartPoint(world: Vec3) {
    this._startWorld = world;
    this._chaining = false;
    this._typeBuffer = '';
  }

  /**
   * Handle keyboard input. Returns true if the event was consumed.
   */
  keyDown(key: string): boolean {
    // Axis lock: X/Y/Z keys toggle lock on that world axis, second press unlocks
    if (key === 'x' || key === 'X') { this._axisLock = this._axisLock === 'x' ? null : 'x'; return true; }
    if (key === 'y' || key === 'Y') { this._axisLock = this._axisLock === 'y' ? null : 'y'; return true; }
    if (key === 'z' || key === 'Z') { this._axisLock = this._axisLock === 'z' ? null : 'z'; return true; }
    // Arrow keys still work: Right=X, Up=Z (vertical), Left=Y, Down=unlock
    if (key === 'ArrowRight') { this._axisLock = 'x'; return true; }
    if (key === 'ArrowLeft')  { this._axisLock = 'y'; return true; }
    if (key === 'ArrowUp')    { this._axisLock = 'z'; return true; }
    if (key === 'ArrowDown')  { this._axisLock = null; return true; }
    if (key === 'Escape') { this.reset(); return true; }

    // Numeric length input
    if ((key >= '0' && key <= '9') || key === '.') {
      if (!this._startWorld) return false;
      this._typeBuffer += key;
      return true;
    }
    if (key === 'Backspace') {
      this._typeBuffer = this._typeBuffer.slice(0, -1);
      return true;
    }

    if (key === 'Enter') {
      return this._commitTypedLength();
    }

    return false;
  }

  /** Lock/unlock axis programmatically. */
  setAxisLock(lock: AxisLock) {
    this._axisLock = lock;
  }

  // ─── Private ─────────────────────────────────────────────────────────────

  private _resolveWorld(snapWorld: Vec3, _plane: SketchPlaneInput): Vec3 {
    if (!this._startWorld || !this._axisLock) return snapWorld;
    return constrainToWorldAxis(snapWorld, this._startWorld, this._axisLock);
  }

  private _commitTypedLength(): boolean {
    if (!this._startWorld || !this._previewWorld) return false;
    const len = parseFloat(this._typeBuffer);
    if (isNaN(len) || len <= 0) return false;

    const dx = this._previewWorld[0] - this._startWorld[0];
    const dy = this._previewWorld[1] - this._startWorld[1];
    const dz = this._previewWorld[2] - this._startWorld[2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.001) return false;

    const endWorld: Vec3 = [
      this._startWorld[0] + (dx / d) * len,
      this._startWorld[1] + (dy / d) * len,
      this._startWorld[2] + (dz / d) * len,
    ];

    if (this._chaining) {
      this._onCommand?.({ type: 'append_point', point: endWorld });
    } else {
      this._onCommand?.({ type: 'commit_line', from: this._startWorld, to: endWorld });
    }

    this._startWorld = endWorld;
    this._chaining = true;
    this._previewWorld = null;
    this._typeBuffer = '';
    return true;
  }

  private _emit(_cmd: ToolCommand) {
    // Handled inline in pointerDown — this is a no-op placeholder
    // kept for potential future event bus integration.
  }
}

// ─── Pure utility functions ──────────────────────────────────────────────────

/** World-space unit vectors for each axis (Three.js convention: X=right, Y=up, Z=depth). */
export const AXIS_DIR: Record<NonNullable<AxisLock>, Vec3> = {
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
};

/** Axis display colors matching the scene axis helper. */
export const AXIS_COLOR: Record<NonNullable<AxisLock>, string> = {
  x: '#ef4444', // red
  y: '#22c55e', // green
  z: '#3b82f6', // blue
};

export function dist3(a: Vec3, b: Vec3): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

/** Infer the dominant world axis from a delta vector (Three.js convention). */
export function inferWorldAxis(dx: number, dy: number, dz: number): AxisLock {
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  if (ax < 0.001 && ay < 0.001 && az < 0.001) return null;
  if (ax >= ay && ax >= az) return 'x';
  if (ay >= ax && ay >= az) return 'y';
  return 'z';
}

/**
 * Constrain rawWorld to a ray from fromWorld along the given world axis.
 * Projects rawWorld onto that ray using dot product.
 */
export function constrainToWorldAxis(rawWorld: Vec3, fromWorld: Vec3, lock: NonNullable<AxisLock>): Vec3 {
  const dir = AXIS_DIR[lock];
  const dx = rawWorld[0] - fromWorld[0];
  const dy = rawWorld[1] - fromWorld[1];
  const dz = rawWorld[2] - fromWorld[2];
  // Project delta onto axis direction
  const t = dx * dir[0] + dy * dir[1] + dz * dir[2];
  return [
    fromWorld[0] + dir[0] * t,
    fromWorld[1] + dir[1] * t,
    fromWorld[2] + dir[2] * t,
  ];
}

/** @deprecated Use constrainToWorldAxis instead. */
export function constrainToAxis(rawWorld: Vec3, fromWorld: Vec3, lock: AxisLock, plane: SketchPlaneInput): Vec3 {
  if (!lock) return rawWorld;
  return constrainToWorldAxis(rawWorld, fromWorld, lock);
}

/** Lift a world point along the plane normal for preview rendering. */
export function liftForPreview(world: Vec3, plane: SketchPlaneInput, amount = 0.02): Vec3 {
  return [
    world[0] + plane.normal[0] * amount,
    world[1] + plane.normal[1] * amount,
    world[2] + plane.normal[2] * amount,
  ];
}

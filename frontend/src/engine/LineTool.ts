/**
 * LineTool: Two-click line creation with live rubber-band preview.
 * Wired to: TopologyGraph, InferenceEngine, GeometryRenderer, AxisConstraint.
 *
 * Convention: Three.js native (X=right, Y=up, Z=depth).
 */

import { Vector3, Vector2, Plane, Line, BufferGeometry, LineBasicMaterial, BufferAttribute, Scene } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { InferenceEngine, type SnapResult } from './inference';
import { GeometryRenderer } from './GeometryRenderer';
import { checkAxisSnap, type AxisSnapResult, type AxisLock } from './AxisConstraint';
import type { CameraRef } from './inference';

const _drawPlane = new Plane();
const _vertPlane = new Plane();
const _intersection = new Vector3();
const _vertIntersection = new Vector3();
const _resolvedTarget = new Vector3();
const _axisResult: AxisSnapResult = { snappedPoint: new Vector3(), color: null };
const _snapResult: SnapResult = { point: new Vector3(), type: 'none', color: null, associatedDirection: null };
const _lookDir = new Vector3();
const _camRight = new Vector3();

// Threshold to detect axis-aligned ortho views (front/back/top/bottom/left/right)
const ORTHO_THRESHOLD = 0.85;

// [EQUAL_LENGTH_INFERENCE] — magenta color for equal-length snap
const EQUAL_LENGTH_COLOR = 0xff00ff;
const EQUAL_LENGTH_TOLERANCE = 0.12; // world units

export class LineTool implements Tool {
  readonly name = 'line';

  private startPoint: Vector3 | null = null;
  private startNdc = new Vector2();  // screen-space NDC of first click
  private previewLine: Line;
  private previewMaterial: LineBasicMaterial;

  private inferredDir = new Vector3();
  private hasInferredDir = false;
  private _axisLock: AxisLock = null;
  // Shift-hold axis lock (SketchUp-style): locks to whichever axis is highlighted
  private _shiftLock: AxisLock = null;
  private _lastDetectedAxis: AxisLock = null;

  // VCB typed-length input
  private _typedBuffer = '';
  private _lastDirection = new Vector3();
  private _hasDirection = false;
  private _onVcbUpdate: ((text: string) => void) | null = null;
  private _onCommit: (() => void) | null = null;
  private _onSnap: ((point: Vector3 | null, color: number) => void) | null = null;
  private _onEqualLength: ((posA: Vector3 | null, posB: Vector3) => void) | null = null;
  private _onCursorWorld: ((point: Vector3 | null) => void) | null = null;

  // Hover dwell — feeds inference × inference
  private _dwellTimer: ReturnType<typeof setTimeout> | null = null;
  private _dwellCandidate: Vector3 | null = null;

  constructor(
    private scene: Scene,
    private graph: TopologyGraph,
    private inference: InferenceEngine,
    private geoRenderer: GeometryRenderer,
    private cameraRef: CameraRef
  ) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    this.previewMaterial = new LineBasicMaterial({ color: 0x000000 });
    this.previewLine = new Line(geo, this.previewMaterial);
    this.previewLine.frustumCulled = false;
    this.previewLine.visible = false;
    this.scene.add(this.previewLine);
  }

  public onVcbUpdate(cb: (text: string) => void): void {
    this._onVcbUpdate = cb;
  }

  public onCommit(cb: () => void): void {
    this._onCommit = cb;
  }

  public onSnap(cb: (point: Vector3 | null, color: number) => void): void {
    this._onSnap = cb;
  }

  public onEqualLength(cb: (posA: Vector3 | null, posB: Vector3) => void): void {
    this._onEqualLength = cb;
  }

  public onCursorWorld(cb: (point: Vector3 | null) => void): void {
    this._onCursorWorld = cb;
  }

  public onDeactivate(): void {
    this.startPoint = null;
    this.startNdc.set(0, 0);
    this.previewLine.visible = false;
    this.hasInferredDir = false;
    this._axisLock = null;
    this._shiftLock = null;
    this._lastDetectedAxis = null;
    this._typedBuffer = '';
    this._hasDirection = false;
    this._onVcbUpdate?.('');
    this._onSnap?.(null, 0);
    this._onEqualLength?.(null, new Vector3());
    this._clearDwell();
    this.inference.clearHoverPoints();
  }

  private _clearDwell(): void {
    if (this._dwellTimer !== null) { clearTimeout(this._dwellTimer); this._dwellTimer = null; }
    this._dwellCandidate = null;
  }

  public onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;

    const point = this.resolvePoint(ctx);
    if (!point) return;

    if (!this.startPoint) {
      this.startPoint = point.clone();
      this.startNdc.copy(ctx.ndc);
      this.previewLine.visible = true;
    } else {
      const vA = this.graph.addVertex(this.startPoint.x, this.startPoint.y, this.startPoint.z);
      const vB = this.graph.addVertex(point.x, point.y, point.z);
      if (vA !== vB) {
        this.graph.addEdge(vA, vB);
        this.geoRenderer.markDirty();
        this._onCommit?.();
      }
      this.startPoint.copy(point);
      this.startNdc.copy(ctx.ndc);
      // Clear hover points after each commit so next segment starts fresh
      this.inference.clearHoverPoints();
    }
    // Do NOT reset hasInferredDir here — parallel inference persists across chained edges
  }

  public onMouseMove(ctx: ViewportEventContext): void {
    // Always check snap for indicator (even before first click)
    this.inference.snapFromRay(ctx.ray, ctx.ndc, _snapResult);
    if (_snapResult.type !== 'none') {
      this._onSnap?.(_snapResult.point, _snapResult.color ?? 0x22c55e);
      // Dwell: if cursor stays on an endpoint/midpoint for 400ms, register as hover point
      if (_snapResult.type === 'endpoint' || _snapResult.type === 'origin' || _snapResult.type === 'midpoint') {
        const p = _snapResult.point;
        if (!this._dwellCandidate || this._dwellCandidate.distanceToSquared(p) > 0.0001) {
          this._clearDwell();
          this._dwellCandidate = p.clone();
          const dir = _snapResult.associatedDirection?.clone() ?? null;
          // First hover point: add immediately so inference rays appear right away
          // Subsequent points (inference × inference): require 400ms dwell
          if (this.inference.getHoverPointCount() === 0) {
            this.inference.addHoverPoint(this._dwellCandidate, dir);
          } else {
            this._dwellTimer = setTimeout(() => {
              if (this._dwellCandidate) this.inference.addHoverPoint(this._dwellCandidate, dir);
              this._dwellTimer = null;
            }, 400);
          }
        }
      } else {
        this._clearDwell();
      }
    } else {
      this._onSnap?.(null, 0);
      this._clearDwell();
    }

    if (!this.startPoint) return;

    const point = this.resolvePoint(ctx);
    if (!point) return;

    this._onCursorWorld?.(point.clone());

    const attr = this.previewLine.geometry.getAttribute('position') as BufferAttribute;
    const positions = attr.array as Float32Array;
    positions[0] = this.startPoint.x;
    positions[1] = this.startPoint.y;
    positions[2] = this.startPoint.z;
    positions[3] = point.x;
    positions[4] = point.y;
    positions[5] = point.z;
    attr.needsUpdate = true;
  }

  public onMouseUp(_ctx: ViewportEventContext): void {}

  public onKeyDown(ctx: ViewportEventContext): void {
    const e = ctx.originalEvent as KeyboardEvent;
    const key = e.key;

    if (key === 'Escape') { this.onDeactivate(); return; }

    // Shift-hold lock: lock to whichever axis is currently highlighted
    if (key === 'Shift' && !this._axisLock && this._lastDetectedAxis) {
      this._shiftLock = this._lastDetectedAxis;
      return;
    }

    switch (key) {
      case 'ArrowRight': this._axisLock = this._axisLock === 'x' ? null : 'x'; this._shiftLock = null; return;
      case 'ArrowLeft':  this._axisLock = this._axisLock === 'y' ? null : 'y'; this._shiftLock = null; return;
      case 'ArrowUp':    this._axisLock = this._axisLock === 'z' ? null : 'z'; this._shiftLock = null; return;
      case 'ArrowDown':  this._axisLock = null; this._shiftLock = null; return;
    }
    // Digits/symbols are handled by VCB UI — do not capture here
  }

  public onKeyUp(ctx: ViewportEventContext): void {
    const e = ctx.originalEvent as KeyboardEvent;
    if (e.key === 'Shift') {
      this._shiftLock = null;
    }
  }

  public handleVcbCommit(input: string): void {
    if (!this.startPoint || !this._hasDirection) return;
    const length = parseFloat(input);
    if (isNaN(length) || length <= 0) return;

    const endpoint = new Vector3()
      .copy(this.startPoint)
      .addScaledVector(this._lastDirection, length);

    const vA = this.graph.addVertex(this.startPoint.x, this.startPoint.y, this.startPoint.z);
    const vB = this.graph.addVertex(endpoint.x, endpoint.y, endpoint.z);
    if (vA !== vB) {
      this.graph.addEdge(vA, vB);
      this.geoRenderer.markDirty();
      this._onCommit?.();
    }

    this.startPoint.copy(endpoint);
    this._typedBuffer = '';
    this._hasDirection = false;
    this.hasInferredDir = false;
    this._onVcbUpdate?.('');
  }

  private commitTypedLength(): void {
    if (!this.startPoint || !this._hasDirection || !this._typedBuffer) return;

    const length = parseFloat(this._typedBuffer);
    if (isNaN(length) || length <= 0) {
      this._typedBuffer = '';
      this._onVcbUpdate?.('');
      return;
    }

    const endpoint = new Vector3()
      .copy(this.startPoint)
      .addScaledVector(this._lastDirection, length);

    const vA = this.graph.addVertex(this.startPoint.x, this.startPoint.y, this.startPoint.z);
    const vB = this.graph.addVertex(endpoint.x, endpoint.y, endpoint.z);
    if (vA !== vB) {
      this.graph.addEdge(vA, vB);
      this.geoRenderer.markDirty();
    }

    this.startPoint.copy(endpoint);
    this._typedBuffer = '';
    this._hasDirection = false;
    this.hasInferredDir = false;
    this._onVcbUpdate?.('');
  }

  private resolvePoint(ctx: ViewportEventContext): Vector3 | null {
    // 1. Inference snap (endpoint / midpoint / origin)
    this.inference.snapFromRay(ctx.ray, ctx.ndc, _snapResult);
    if (_snapResult.type !== 'none') {
      this.previewMaterial.color.setHex(_snapResult.color ?? 0x000000);
      if (_snapResult.associatedDirection) {
        this.inferredDir.copy(_snapResult.associatedDirection);
        this.hasInferredDir = true;
      }
      _resolvedTarget.copy(_snapResult.point);
      this._onSnap?.(_resolvedTarget, _snapResult.color ?? 0x22c55e);
      this._onCursorWorld?.(_resolvedTarget.clone());
      return _resolvedTarget;
    }
    this._onSnap?.(null, 0);

    // 1.5 Inference × inference snap
    if (this.inference.snapInferenceIntersection(ctx.ndc, _snapResult)) {
      this.previewMaterial.color.setHex(_snapResult.color ?? 0xffffff);
      _resolvedTarget.copy(_snapResult.point);
      this._onSnap?.(_resolvedTarget, _snapResult.color ?? 0xffffff);
      this._onCursorWorld?.(_resolvedTarget.clone());
      return _resolvedTarget;
    }

    // 2. Drawing plane — SketchUp model
    //
    // Derive view type from camera look direction:
    //   |lookDir · X| > 0.85  → left/right view  → YZ plane  (X = const)
    //   |lookDir · Y| > 0.85  → top/bottom view  → XZ plane  (Y = const)
    //   |lookDir · Z| > 0.85  → front/back view  → XY plane  (Z = const)
    //   otherwise             → iso/perspective  → ground plane (Y = const)
    //                           + vertical plane fallback for upward drawing
    //
    // All 3 axes are always available for axis snap (no filtering).

    const cam = this.cameraRef.current;
    const anchor = this.startPoint ?? new Vector3(0, 0, 0);

    _lookDir.set(0, 0, -1).applyQuaternion((cam as any).quaternion).normalize();

    const absX = Math.abs(_lookDir.x);
    const absY = Math.abs(_lookDir.y);
    const absZ = Math.abs(_lookDir.z);

    let hit = false;

    if (absX > ORTHO_THRESHOLD) {
      // Left / Right view — YZ plane at anchor.x
      _drawPlane.set(new Vector3(1, 0, 0), -anchor.x);
      hit = !!ctx.ray.intersectPlane(_drawPlane, _intersection);
    } else if (absY > ORTHO_THRESHOLD) {
      // Top / Bottom view — XZ plane at anchor.y
      _drawPlane.set(new Vector3(0, 1, 0), -anchor.y);
      hit = !!ctx.ray.intersectPlane(_drawPlane, _intersection);
    } else if (absZ > ORTHO_THRESHOLD) {
      // Front / Back view — XY plane at anchor.z
      _drawPlane.set(new Vector3(0, 0, 1), -anchor.z);
      hit = !!ctx.ray.intersectPlane(_drawPlane, _intersection);
    } else {
      // Iso / Perspective — SketchUp model:
      // Compare screen-space movement from the first click.
      // If cursor has moved more vertically than horizontally on screen,
      // use a vertical plane through startPoint facing the camera.
      // Otherwise use the ground plane (Y=const).
      // This matches SketchUp exactly — it's a 2D screen comparison, not 3D.
      const screenDx = Math.abs(ctx.ndc.x - this.startNdc.x);
      const screenDy = Math.abs(ctx.ndc.y - this.startNdc.y);
      const useVertical = this.startPoint && screenDy > screenDx * 2;

      if (useVertical) {
        _camRight.set(1, 0, 0).applyQuaternion((cam as any).quaternion).normalize();
        const vertNormal = new Vector3().crossVectors(_camRight, new Vector3(0, 1, 0)).normalize();
        _vertPlane.setFromNormalAndCoplanarPoint(vertNormal, this.startPoint!);
        hit = !!ctx.ray.intersectPlane(_vertPlane, _intersection);
      }

      if (!hit) {
        // Ground plane at anchor.y
        _drawPlane.set(new Vector3(0, 1, 0), -anchor.y);
        const groundHit = ctx.ray.intersectPlane(_drawPlane, _intersection);
        if (groundHit) {
          hit = true;
        } else {
          // Fallback: camera-facing plane
          _lookDir.set(0, 0, 1).applyQuaternion((cam as any).quaternion).normalize();
          _drawPlane.setFromNormalAndCoplanarPoint(_lookDir, anchor);
          hit = !!ctx.ray.intersectPlane(_drawPlane, _intersection);
        }
      }
    }

    if (!hit) return null;

    // 3. Axis constraint — all 3 axes always available (no view filtering)
    const effectiveLock = this._axisLock ?? this._shiftLock;
    if (this.startPoint) {
      checkAxisSnap(
        this.startPoint,
        _intersection,
        _axisResult,
        this.hasInferredDir ? this.inferredDir : null,
        effectiveLock,
        cam
      );

      if (_axisResult.color === 0xff3b30) this._lastDetectedAxis = 'x';
      else if (_axisResult.color === 0x34c759) this._lastDetectedAxis = 'y';
      else if (_axisResult.color === 0x007aff) this._lastDetectedAxis = 'z';
      else this._lastDetectedAxis = null;

      _resolvedTarget.copy(_axisResult.snappedPoint);

      // [EQUAL_LENGTH_INFERENCE]
      const currentLen = _resolvedTarget.distanceTo(this.startPoint);
      let equalSnapped = false;
      if (currentLen > 0.01) {
        const edges = this.graph.getAllEdges();
        for (let i = 0; i < edges.length; i++) {
          const edge = edges[i];
          const a = this.graph.getVertex(edge.vertexA)!;
          const b = this.graph.getVertex(edge.vertexB)!;
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
          const edgeLen = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (Math.abs(currentLen - edgeLen) < EQUAL_LENGTH_TOLERANCE) {
            const dir = _resolvedTarget.clone().sub(this.startPoint).normalize();
            _resolvedTarget.copy(this.startPoint).addScaledVector(dir, edgeLen);
            this.previewMaterial.color.setHex(EQUAL_LENGTH_COLOR);
            this._onEqualLength?.(
              new Vector3(a.x, a.y, a.z),
              new Vector3(b.x, b.y, b.z)
            );
            equalSnapped = true;
            break;
          }
        }
      }
      if (!equalSnapped) this._onEqualLength?.(null, new Vector3());
      // [/EQUAL_LENGTH_INFERENCE]

      if (!equalSnapped) this.previewMaterial.color.setHex(_axisResult.color ?? 0x222222);

      if (_axisResult.color !== null || equalSnapped) {
        this._lastDirection.subVectors(_resolvedTarget, this.startPoint).normalize();
        this._hasDirection = true;
      }

      if (this._onVcbUpdate) {
        this._onVcbUpdate(_resolvedTarget.distanceTo(this.startPoint).toFixed(2));
      }

      return _resolvedTarget;
    }

    this.previewMaterial.color.setHex(0x222222);
    _resolvedTarget.copy(_intersection);
    return _resolvedTarget;
  }
}

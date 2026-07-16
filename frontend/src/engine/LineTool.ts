/**
 * LineTool: Two-click line creation with live rubber-band preview.
 * Wired to: TopologyGraph, InferenceEngine, GeometryRenderer, AxisConstraint.
 *
 * Convention: Three.js native (X=right, Y=up, Z=depth).
 */

import { Vector3, Plane, Line, BufferGeometry, LineBasicMaterial, BufferAttribute, Scene } from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { InferenceEngine, type SnapResult } from './inference';
import { GeometryRenderer } from './GeometryRenderer';
import { checkAxisSnap, type AxisSnapResult, type AxisLock } from './AxisConstraint';
import type { CameraRef } from './inference';

const _groundPlane = new Plane(new Vector3(0, 1, 0), 0);
const _elevatedPlane = new Plane(new Vector3(0, 1, 0), 0);
const _verticalPlane = new Plane();
const _fallbackPlane = new Plane();
const _intersection = new Vector3();
const _resolvedTarget = new Vector3();
const _axisResult: AxisSnapResult = { snappedPoint: new Vector3(), color: null };
const _snapResult: SnapResult = { point: new Vector3(), type: 'none', color: null, associatedDirection: null };
const _camDir = new Vector3();
const _lookDir = new Vector3();

// [EQUAL_LENGTH_INFERENCE] — magenta color for equal-length snap
const EQUAL_LENGTH_COLOR = 0xff00ff;
const EQUAL_LENGTH_TOLERANCE = 0.12; // world units

export class LineTool implements Tool {
  readonly name = 'line';

  private startPoint: Vector3 | null = null;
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

  public onDeactivate(): void {
    this.startPoint = null;
    this.previewLine.visible = false;
    this.hasInferredDir = false;
    this._axisLock = null;
    this._shiftLock = null;
    this._lastDetectedAxis = null;
    this._typedBuffer = '';
    this._hasDirection = false;
    this._onVcbUpdate?.('');
    this._onSnap?.(null, 0);
  }

  public onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;

    const point = this.resolvePoint(ctx);
    if (!point) return;

    if (!this.startPoint) {
      this.startPoint = point.clone();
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
    }

    this.hasInferredDir = false;
  }

  public onMouseMove(ctx: ViewportEventContext): void {
    // Always check snap for indicator (even before first click)
    this.inference.snapFromRay(ctx.ray, ctx.ndc, _snapResult);
    if (_snapResult.type !== 'none') {
      this._onSnap?.(_snapResult.point, _snapResult.color ?? 0x22c55e);
    } else {
      this._onSnap?.(null, 0);
    }

    if (!this.startPoint) return;

    const point = this.resolvePoint(ctx);
    if (!point) return;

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
    // 1. Inference snap
    this.inference.snapFromRay(ctx.ray, ctx.ndc, _snapResult);
    if (_snapResult.type !== 'none') {
      this.previewMaterial.color.setHex(_snapResult.color ?? 0x000000);
      if (_snapResult.associatedDirection) {
        this.inferredDir.copy(_snapResult.associatedDirection);
        this.hasInferredDir = true;
      }
      _resolvedTarget.copy(_snapResult.point);
      this._onSnap?.(_resolvedTarget, _snapResult.color ?? 0x22c55e);
      return _resolvedTarget;
    }
    this._onSnap?.(null, 0);

    // 2. Plane intersection
    // SketchUp approach: intersect BOTH ground and vertical planes,
    // then pick whichever gives better axis alignment.
    // This allows Y-axis to be reached naturally without any lock.
    let hit = false;
    // Effective lock: arrow-key lock > shift-hold lock > auto-snap
    const effectiveLock = this._axisLock ?? this._shiftLock;

    if (this.startPoint) {
      // Always compute vertical plane intersection
      _camDir.copy(this.cameraRef.current.position).sub(this.startPoint);
      _camDir.y = 0;
      if (_camDir.lengthSq() < 1e-6) _camDir.set(0, 0, 1);
      _camDir.normalize();
      _verticalPlane.setFromNormalAndCoplanarPoint(_camDir, this.startPoint);

      // If locked to Y, only use vertical plane
      if (effectiveLock === 'y') {
        hit = !!ctx.ray.intersectPlane(_verticalPlane, _intersection);
      } else {
        // Intersect both planes, pick the one whose result aligns better with an axis
        const groundHit = ctx.ray.intersectPlane(
          Math.abs(this.startPoint.y) > 1e-6
            ? _elevatedPlane.set(_groundPlane.normal, -this.startPoint.y)
            : _groundPlane,
          _intersection
        );
        const vertHit = ctx.ray.intersectPlane(_verticalPlane, _lookDir); // reuse _lookDir as temp

        if (groundHit && vertHit) {
          // Compare: which gives a direction closer to a single axis?
          const gDir = _intersection.clone().sub(this.startPoint);
          const vDir = _lookDir.clone().sub(this.startPoint);
          const gLen = gDir.length();
          const vLen = vDir.length();

          if (gLen > 1e-6 && vLen > 1e-6) {
            gDir.normalize();
            vDir.normalize();
            // Best axis alignment = highest absolute component
            const gMax = Math.max(Math.abs(gDir.x), Math.abs(gDir.y), Math.abs(gDir.z));
            const vMax = Math.max(Math.abs(vDir.x), Math.abs(vDir.y), Math.abs(vDir.z));
            if (vMax > gMax) {
              _intersection.copy(_lookDir);
            }
          } else if (vLen > 1e-6) {
            _intersection.copy(_lookDir);
          }
          hit = true;
        } else if (groundHit) {
          hit = true;
        } else if (vertHit) {
          _intersection.copy(_lookDir);
          hit = true;
        }
      }
    }

    if (!hit) {
      hit = !!ctx.ray.intersectPlane(_groundPlane, _intersection);
    }
    if (!hit) {
      const cam = this.cameraRef.current;
      _lookDir.set(0, 0, -1).applyQuaternion((cam as any).quaternion);
      const coplanarPoint = this.startPoint ?? _intersection.set(0, 0, 0);
      _fallbackPlane.setFromNormalAndCoplanarPoint(_lookDir, coplanarPoint);
      if (!ctx.ray.intersectPlane(_fallbackPlane, _intersection)) return null;
    }

    // 3. Axis constraint
    if (this.startPoint) {
      checkAxisSnap(
        this.startPoint,
        _intersection,
        _axisResult,
        this.hasInferredDir ? this.inferredDir : null,
        effectiveLock
      );

      // Track which axis is currently detected (for Shift-lock capture)
      if (_axisResult.color === 0xff3b30) this._lastDetectedAxis = 'x';
      else if (_axisResult.color === 0x34c759) this._lastDetectedAxis = 'y';
      else if (_axisResult.color === 0x007aff) this._lastDetectedAxis = 'z';
      else this._lastDetectedAxis = null;

      _resolvedTarget.copy(_axisResult.snappedPoint);

      // [EQUAL_LENGTH_INFERENCE] — snap to matching edge length
      const currentLen = _resolvedTarget.distanceTo(this.startPoint);
      let equalSnapped = false;
      if (currentLen > 0.01) {
        const edgeLengths = this.graph.getEdgeLengths();
        for (let i = 0; i < edgeLengths.length; i++) {
          if (Math.abs(currentLen - edgeLengths[i]) < EQUAL_LENGTH_TOLERANCE) {
            // Snap to exact matching length along current direction
            const dir = _resolvedTarget.clone().sub(this.startPoint).normalize();
            _resolvedTarget.copy(this.startPoint).addScaledVector(dir, edgeLengths[i]);
            this.previewMaterial.color.setHex(EQUAL_LENGTH_COLOR);
            equalSnapped = true;
            break;
          }
        }
      }
      // [/EQUAL_LENGTH_INFERENCE]

      if (!equalSnapped) {
        this.previewMaterial.color.setHex(_axisResult.color ?? 0x222222);
      }

      if (_axisResult.color !== null || equalSnapped) {
        this._lastDirection.subVectors(_resolvedTarget, this.startPoint).normalize();
        this._hasDirection = true;
      }

      if (this._onVcbUpdate) {
        const len = _resolvedTarget.distanceTo(this.startPoint);
        this._onVcbUpdate(len.toFixed(2));
      }

      return _resolvedTarget;
    }

    this.previewMaterial.color.setHex(0x222222);
    _resolvedTarget.copy(_intersection);
    this._onSnap?.(null, 0);
    return _resolvedTarget;
  }
}

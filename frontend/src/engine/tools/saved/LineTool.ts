/**
 * LineTool: Two-click line creation with live rubber-band preview.
 * Fixes: buffer mutation, inferred direction lifecycle, pre-click snap visibility.
 *
 * Convention: Three.js native (X=right, Y=up, Z=depth).
 * This is the WORKING reference implementation — do not modify without running tests.
 */

import { Vector3, Scene, Line, BufferGeometry, LineBasicMaterial, BufferAttribute, Plane } from 'three';
import { Tool } from './ToolManager';
import { ViewportEventContext } from '../components/Viewport';
import { TopologyGraph } from '../math/TopologyGraph';
import { InferenceEngine, SnapResult } from '../math/InferenceEngine';
import { checkAxisSnap, AxisSnapResult, AxisLock } from '../math/AxisConstraint';
import { GeometryRenderer } from '../engine/GeometryRenderer';
import { CameraRef } from '../engine/CoreApp';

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

export class LineTool implements Tool {
  readonly name = 'line';

  private startPoint: Vector3 | null = null;
  private previewLine: Line;
  private previewMaterial: LineBasicMaterial;

  private inferredDir = new Vector3();
  private hasInferredDir = false;
  private _axisLock: AxisLock = null;

  // VCB typed-length input
  private _typedBuffer = '';
  private _lastDirection = new Vector3();
  private _hasDirection = false;
  private _onVcbUpdate: ((text: string) => void) | null = null;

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

  /** Register a callback to update the VCB display. */
  public onVcbUpdate(cb: (text: string) => void): void {
    this._onVcbUpdate = cb;
  }

  public onDeactivate(): void {
    this.startPoint = null;
    this.previewLine.visible = false;
    this.hasInferredDir = false;
    this._axisLock = null;
    this._typedBuffer = '';
    this._hasDirection = false;
    this._onVcbUpdate?.('');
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
      }
      this.startPoint.copy(point);
    }

    // Clear inferred direction on commit so it doesn't leak into next segment
    this.hasInferredDir = false;
  }

  public onMouseMove(ctx: ViewportEventContext): void {
    if (!this.startPoint) return;

    const point = this.resolvePoint(ctx);
    if (!point) return;

    // Write directly to the live GPU buffer attribute array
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

    // Escape
    if (key === 'Escape') {
      this.onDeactivate();
      return;
    }

    // Arrow keys for axis lock
    switch (key) {
      case 'ArrowRight':
        this._axisLock = this._axisLock === 'x' ? null : 'x';
        return;
      case 'ArrowLeft':
        this._axisLock = this._axisLock === 'y' ? null : 'y';
        return;
      case 'ArrowUp':
        this._axisLock = this._axisLock === 'z' ? null : 'z';
        return;
      case 'ArrowDown':
        this._axisLock = null;
        return;
    }

    // VCB: typed length input (only while drawing)
    if (!this.startPoint) return;

    if (key === 'Enter') {
      this.commitTypedLength();
      return;
    }
    if (key === 'Backspace') {
      this._typedBuffer = this._typedBuffer.slice(0, -1);
      this._onVcbUpdate?.(this._typedBuffer);
      return;
    }
    // Accept digits and decimal point
    if (/^[0-9.]$/.test(key)) {
      this._typedBuffer += key;
      this._onVcbUpdate?.(this._typedBuffer);
    }
  }

  private commitTypedLength(): void {
    if (!this.startPoint || !this._hasDirection || !this._typedBuffer) return;

    const length = parseFloat(this._typedBuffer);
    if (isNaN(length) || length <= 0) {
      this._typedBuffer = '';
      this._onVcbUpdate?.('');
      return;
    }

    // Compute endpoint: startPoint + direction * length
    const endpoint = new Vector3()
      .copy(this.startPoint)
      .addScaledVector(this._lastDirection, length);

    // Commit edge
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
      return _resolvedTarget;
    }

    // 2. Plane intersection — use vertical plane (facing camera) when Shift is held
    //    to enable green (Y) axis drawing
    let hit = false;
    if (this.startPoint && ctx.shiftKey) {
      // Build a vertical plane through startPoint, facing the camera
      _camDir.copy(this.cameraRef.current.position).sub(this.startPoint);
      _camDir.y = 0; // Keep plane vertical
      _camDir.normalize();
      _verticalPlane.setFromNormalAndCoplanarPoint(_camDir, this.startPoint);
      hit = !!ctx.ray.intersectPlane(_verticalPlane, _intersection);
    }

    if (!hit) {
      // Use elevated horizontal plane at startPoint.y so horizontal
      // drawing works at any elevation (not just ground level)
      // Only accept if ray is NOT parallel to the plane (avoids degenerate in-plane hits)
      if (this.startPoint && Math.abs(this.startPoint.y) > 1e-6) {
        const dot = ctx.ray.direction.dot(_groundPlane.normal);
        if (Math.abs(dot) > 1e-6) {
          _elevatedPlane.set(_groundPlane.normal, -this.startPoint.y);
          hit = !!ctx.ray.intersectPlane(_elevatedPlane, _intersection);
        }
      }
      if (!hit) {
        hit = !!ctx.ray.intersectPlane(_groundPlane, _intersection);
      }
      // Fallback: camera-facing plane when ground/elevated planes are parallel to ray
      // (happens in ortho side views: front, right, left, back)
      if (!hit) {
        const cam = this.cameraRef.current;
        _lookDir.set(0, 0, -1).applyQuaternion(cam.quaternion);
        const coplanarPoint = this.startPoint ?? _intersection.set(0, 0, 0);
        _fallbackPlane.setFromNormalAndCoplanarPoint(_lookDir, coplanarPoint);
        if (!ctx.ray.intersectPlane(_fallbackPlane, _intersection)) return null;
      }
    }

    // 3. Axis constraint (with optional inferred parallel direction + axis lock)
    if (this.startPoint) {
      checkAxisSnap(
        this.startPoint,
        _intersection,
        _axisResult,
        this.hasInferredDir ? this.inferredDir : null,
        this._axisLock
      );
      this.previewMaterial.color.setHex(_axisResult.color ?? 0x222222);
      _resolvedTarget.copy(_axisResult.snappedPoint);

      // Track direction for VCB typed-length
      if (_axisResult.color !== null) {
        this._lastDirection.subVectors(_axisResult.snappedPoint, this.startPoint).normalize();
        this._hasDirection = true;
      }

      // Update VCB with current length if not typing
      if (!this._typedBuffer && this._onVcbUpdate) {
        const len = _axisResult.snappedPoint.distanceTo(this.startPoint);
        this._onVcbUpdate(len.toFixed(1));
      }

      return _resolvedTarget;
    }

    this.previewMaterial.color.setHex(0x222222);
    _resolvedTarget.copy(_intersection);
    return _resolvedTarget;
  }
}

/**
 * RectangleTool: Two-click rectangle creation.
 * Click 1 = first corner, Click 2 = opposite corner → commits 4 edges.
 * Uses camera-facing plane so it works in all views (top, front, side, iso).
 */

import {
  Vector3, Plane, Scene,
  LineSegments, BufferGeometry, LineBasicMaterial, BufferAttribute,
} from 'three';
import type { Tool } from './ToolManager';
import type { ViewportEventContext } from './Viewport';
import { TopologyGraph } from './TopologyGraph';
import { InferenceEngine, type SnapResult } from './inference';
import { GeometryRenderer } from './GeometryRenderer';
import type { CameraRef } from './inference';

const _fallbackPlane = new Plane();
const _intersection = new Vector3();
const _lookDir = new Vector3();
const _snapResult: SnapResult = { point: new Vector3(), type: 'none', color: null, associatedDirection: null };

// Preview: 4 line segments = 8 positions (each segment = 2 vertices)
const PREVIEW_POSITIONS = 24; // 4 edges × 2 points × 3 floats

export class RectangleTool implements Tool {
  readonly name = 'rect';

  private corner1: Vector3 | null = null;
  private previewLines: LineSegments;
  private previewPositions: Float32Array;

  private _onSnap: ((point: Vector3 | null, color: number) => void) | null = null;
  private _onVcbUpdate: ((text: string) => void) | null = null;

  constructor(
    private scene: Scene,
    private graph: TopologyGraph,
    private inference: InferenceEngine,
    private geoRenderer: GeometryRenderer,
    private cameraRef: CameraRef,
  ) {
    this.previewPositions = new Float32Array(PREVIEW_POSITIONS);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.previewPositions, 3));
    const mat = new LineBasicMaterial({ color: 0x000000 });
    this.previewLines = new LineSegments(geo, mat);
    this.previewLines.frustumCulled = false;
    this.previewLines.visible = false;
    this.scene.add(this.previewLines);
  }

  public onSnap(cb: (point: Vector3 | null, color: number) => void): void {
    this._onSnap = cb;
  }

  public onVcbUpdate(cb: (text: string) => void): void {
    this._onVcbUpdate = cb;
  }

  public onDeactivate(): void {
    this.corner1 = null;
    this.previewLines.visible = false;
    this._onSnap?.(null, 0);
    this._onVcbUpdate?.('');
  }

  public onMouseDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as MouseEvent).button !== 0) return;
    const pt = this._resolve(ctx);
    if (!pt) return;

    if (!this.corner1) {
      this.corner1 = pt.clone();
      this.previewLines.visible = true;
    } else {
      this._commit(this.corner1, pt);
      this.corner1 = null;
      this.previewLines.visible = false;
      this._onVcbUpdate?.('');
    }
  }

  public onMouseMove(ctx: ViewportEventContext): void {
    // Snap indicator even before first click
    this.inference.snapFromRay(ctx.ray, ctx.ndc, _snapResult);
    if (_snapResult.type !== 'none') {
      this._onSnap?.(_snapResult.point, _snapResult.color ?? 0x22c55e);
    } else {
      this._onSnap?.(null, 0);
    }

    if (!this.corner1) return;
    const pt = this._resolve(ctx);
    if (!pt) return;

    this._updatePreview(this.corner1, pt);

    // VCB: show W × H
    const dx = Math.abs(pt.x - this.corner1.x);
    const dy = Math.abs(pt.y - this.corner1.y);
    const dz = Math.abs(pt.z - this.corner1.z);
    const w = Math.sqrt(dx * dx + dz * dz);
    const h = dy > 0.001 ? dy : Math.sqrt(dx * dx + dz * dz); // fallback for flat views
    this._onVcbUpdate?.(`${w.toFixed(2)} × ${h.toFixed(2)}`);
  }

  public onMouseUp(_ctx: ViewportEventContext): void {}

  public onKeyDown(ctx: ViewportEventContext): void {
    if ((ctx.originalEvent as KeyboardEvent).key === 'Escape') this.onDeactivate();
  }

  public onKeyUp(_ctx: ViewportEventContext): void {}

  // ─── Private ───────────────────────────────────────────────────────────────

  private _resolve(ctx: ViewportEventContext): Vector3 | null {
    // Snap first
    this.inference.snapFromRay(ctx.ray, ctx.ndc, _snapResult);
    if (_snapResult.type !== 'none') return _snapResult.point;

    // Camera-facing plane through corner1 (or origin)
    const cam = this.cameraRef.current;
    const coplanar = this.corner1 ?? new Vector3(0, 0, 0);
    _lookDir.set(0, 0, 1).applyQuaternion((cam as any).quaternion).normalize();
    _fallbackPlane.setFromNormalAndCoplanarPoint(_lookDir, coplanar);
    const hit = ctx.ray.intersectPlane(_fallbackPlane, _intersection);
    return hit ? _intersection : null;
  }

  private _corners(a: Vector3, b: Vector3): [Vector3, Vector3, Vector3, Vector3] {
    const cam = this.cameraRef.current;
    _lookDir.set(0, 0, 1).applyQuaternion((cam as any).quaternion).normalize();

    const diff = b.clone().sub(a);
    // Remove any component along the plane normal (floating point cleanup)
    diff.addScaledVector(_lookDir, -diff.dot(_lookDir));

    const worldUp = new Vector3(0, 1, 0);
    const right = new Vector3().crossVectors(worldUp, _lookDir).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    const up = new Vector3().crossVectors(_lookDir, right).normalize();

    const dRight = diff.dot(right);
    const dUp = diff.dot(up);

    // Build corners by adding exact multiples of right/up to a.
    // All 4 corners are guaranteed coplanar because they share the same
    // plane normal (_lookDir) and are built from the same origin (a).
    const c1 = a.clone();
    const c2 = a.clone().addScaledVector(right, dRight);
    const c3 = a.clone().addScaledVector(right, dRight).addScaledVector(up, dUp);
    const c4 = a.clone().addScaledVector(up, dUp);

    // Snap all 4 corners onto the exact plane through a with normal _lookDir
    // to eliminate any accumulated floating point drift.
    const snapToPlane = (v: Vector3) => {
      const dist = v.clone().sub(a).dot(_lookDir);
      v.addScaledVector(_lookDir, -dist);
    };
    snapToPlane(c2);
    snapToPlane(c3);
    snapToPlane(c4);

    return [c1, c2, c3, c4];
  }

  private _updatePreview(a: Vector3, b: Vector3): void {
    const [c1, c2, c3, c4] = this._corners(a, b);
    const p = this.previewPositions;
    let i = 0;
    for (const [s, e] of [[c1, c2], [c2, c3], [c3, c4], [c4, c1]] as [Vector3, Vector3][]) {
      p[i++] = s.x; p[i++] = s.y; p[i++] = s.z;
      p[i++] = e.x; p[i++] = e.y; p[i++] = e.z;
    }
    (this.previewLines.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  private _commit(a: Vector3, b: Vector3): void {
    const cam = this.cameraRef.current;
    _lookDir.set(0, 0, 1).applyQuaternion((cam as any).quaternion).normalize();

    const diff = b.clone().sub(a);
    diff.addScaledVector(_lookDir, -diff.dot(_lookDir));

    const worldUp = new Vector3(0, 1, 0);
    const right = new Vector3().crossVectors(worldUp, _lookDir).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    const up = new Vector3().crossVectors(_lookDir, right).normalize();

    const dRight = diff.dot(right);
    const dUp = diff.dot(up);

    if (Math.abs(dRight) < 1e-4 || Math.abs(dUp) < 1e-4) return;

    const [c1, c2, c3, c4] = this._corners(a, b);

    const v1 = this.graph.addVertex(c1.x, c1.y, c1.z);
    const v2 = this.graph.addVertex(c2.x, c2.y, c2.z);
    const v3 = this.graph.addVertex(c3.x, c3.y, c3.z);
    const v4 = this.graph.addVertex(c4.x, c4.y, c4.z);

    this.graph.addEdge(v1, v2);
    this.graph.addEdge(v2, v3);
    this.graph.addEdge(v3, v4);
    this.graph.addEdge(v4, v1);

    this.geoRenderer.markDirty();
  }
}

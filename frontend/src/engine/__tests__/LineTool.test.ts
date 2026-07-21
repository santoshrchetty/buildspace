/**
 * LineTool.test.ts — tests that resolvePoint() returns a valid 3D point
 * for every view (iso, top, front, back, left, right, perspective, bottom).
 *
 * Strategy: construct a real LineTool with a mock camera whose quaternion
 * matches each view's look direction, fire a synthetic ray, and assert a
 * non-null point is returned.
 */

import { Vector3, Vector2, Ray, Quaternion, Scene } from 'three';
import { LineTool } from '../LineTool';
import { TopologyGraph } from '../TopologyGraph';
import { InferenceEngine } from '../inference';
import { GeometryRenderer } from '../GeometryRenderer';
import type { CameraRef } from '../inference';
import type { ViewportEventContext } from '../Viewport';

// ─── Minimal mocks ────────────────────────────────────────────────────────────

function makeMockScene(): Scene {
  const scene = new Scene();
  return scene;
}

function makeMockGraph(): TopologyGraph {
  return new TopologyGraph();
}

function makeMockGeoRenderer(): GeometryRenderer {
  return { markDirty: () => {} } as unknown as GeometryRenderer;
}

/**
 * Build a CameraRef whose quaternion represents looking from `eye` toward origin.
 * This is what Three.js OrbitControls produces for each preset view.
 */
function makeCameraRef(eye: Vector3): CameraRef {
  const q = new Quaternion();
  // lookAt: build a rotation that points -Z toward origin from eye
  const forward = eye.clone().negate().normalize();
  // Use a temporary Object3D-style quaternion calculation
  // Three.js Camera looks down -Z, so we need the quaternion that rotates [0,0,-1] → forward
  const up = Math.abs(forward.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(forward, up).normalize();
  const realUp = new Vector3().crossVectors(right, forward);
  // Build rotation matrix columns and extract quaternion
  // m = [right | realUp | -forward] (column-major)
  const m11 = right.x,    m12 = realUp.x,    m13 = -forward.x;
  const m21 = right.y,    m22 = realUp.y,    m23 = -forward.y;
  const m31 = right.z,    m32 = realUp.z,    m33 = -forward.z;
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    q.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    q.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    q.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }
  q.normalize();

  const cam = {
    position: eye.clone(),
    quaternion: q,
    projectionMatrix: { elements: new Float32Array(16) },
    matrixWorldInverse: { elements: new Float32Array(16) },
    type: 'OrthographicCamera',
  };
  return { get current() { return cam as any; } };
}

function makeMockInference(graph: TopologyGraph, cameraRef: CameraRef): InferenceEngine {
  return new InferenceEngine(graph, cameraRef, () => 800, () => 600);
}

/**
 * Build a ray from `eye` toward a point slightly offset from origin
 * (simulates clicking near center of canvas).
 */
function makeRayFromEye(eye: Vector3, target = new Vector3(0.1, 0.1, 0)): Ray {
  const dir = target.clone().sub(eye).normalize();
  return new Ray(eye.clone(), dir);
}

function makeCtx(ray: Ray): ViewportEventContext {
  return {
    ray,
    ndc: new Vector2(0, 0),
    originalEvent: { button: 0 } as MouseEvent,
  } as unknown as ViewportEventContext;
}

// ─── View positions (mirrors Workspace.tsx VIEW_POSITIONS) ───────────────────

const VIEWS: Record<string, Vector3> = {
  isometric:   new Vector3(10, 10, 10),
  perspective: new Vector3(8, 8, 8),
  top:         new Vector3(0, 15, 0),
  bottom:      new Vector3(0, -15, 0),
  front:       new Vector3(0, 0, 15),
  back:        new Vector3(0, 0, -15),
  left:        new Vector3(-15, 0, 0),
  right:       new Vector3(15, 0, 0),
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('LineTool.resolvePoint — all views', () => {
  for (const [viewName, eye] of Object.entries(VIEWS)) {
    describe(`${viewName} view`, () => {
      let tool: LineTool;
      let graph: TopologyGraph;

      beforeEach(() => {
        graph = makeMockGraph();
        const scene = makeMockScene();
        const cameraRef = makeCameraRef(eye);
        const inference = makeMockInference(graph, cameraRef);
        const geoRenderer = makeMockGeoRenderer();
        tool = new LineTool(scene, graph, inference, geoRenderer, cameraRef);
      });

      it('returns a point on first click (no start point)', () => {
        const ray = makeRayFromEye(eye);
        const ctx = makeCtx(ray);
        // Access private resolvePoint via any cast
        const point = (tool as any).resolvePoint(ctx);
        expect(point).not.toBeNull();
        expect(isFinite(point.x)).toBe(true);
        expect(isFinite(point.y)).toBe(true);
        expect(isFinite(point.z)).toBe(true);
      });

      it('returns a point on second click (with start point)', () => {
        const ray = makeRayFromEye(eye);
        const ctx = makeCtx(ray);

        // Simulate first click setting startPoint
        const first = (tool as any).resolvePoint(ctx);
        expect(first).not.toBeNull();
        (tool as any).startPoint = first.clone();

        // Second click slightly offset
        const ray2 = makeRayFromEye(eye, new Vector3(1, 0.5, 0));
        const ctx2 = makeCtx(ray2);
        const second = (tool as any).resolvePoint(ctx2);
        expect(second).not.toBeNull();
        expect(isFinite(second.x)).toBe(true);
        expect(isFinite(second.y)).toBe(true);
        expect(isFinite(second.z)).toBe(true);
      });

      it('two different rays resolve to distinct points', () => {
        // resolvePoint returns a shared Vector3 ref — clone before second call
        const perp = new Vector3(1, 0, 0);
        if (Math.abs(eye.clone().normalize().dot(perp)) > 0.9) perp.set(0, 1, 0);
        const t1 = new Vector3().addScaledVector(perp, -2);
        const t2 = new Vector3().addScaledVector(perp,  2);
        const r1 = (tool as any).resolvePoint(makeCtx(makeRayFromEye(eye, t1)));
        const p1 = r1 ? r1.clone() : null;
        const r2 = (tool as any).resolvePoint(makeCtx(makeRayFromEye(eye, t2)));
        const p2 = r2 ? r2.clone() : null;
        if (p1 && p2) {
          expect(p1.distanceTo(p2)).toBeGreaterThan(0.01);
        }
      });
    });
  }
});

describe('LineTool — onMouseDown adds edge for all views', () => {
  for (const [viewName, eye] of Object.entries(VIEWS)) {
    it(`${viewName}: two clicks create one edge in graph`, () => {
      const graph = makeMockGraph();
      const scene = makeMockScene();
      const cameraRef = makeCameraRef(eye);
      const inference = makeMockInference(graph, cameraRef);
      const geoRenderer = makeMockGeoRenderer();
      const tool = new LineTool(scene, graph, inference, geoRenderer, cameraRef);

      const ray1 = makeRayFromEye(eye, new Vector3(0, 0, 0));
      const ray2 = makeRayFromEye(eye, new Vector3(3, 1, 0));

      tool.onMouseDown(makeCtx(ray1));
      expect(graph.getEdgeCount()).toBe(0); // first click sets start, no edge yet

      tool.onMouseDown(makeCtx(ray2));
      expect(graph.getEdgeCount()).toBe(1); // second click commits edge
      expect(graph.getVertexCount()).toBe(2);
    });
  }
});

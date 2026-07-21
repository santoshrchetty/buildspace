/**
 * multiViewRect.test.ts
 *
 * Draws a complete 3D box (W=4, H=3, D=5) using the line tool across views.
 *
 * Phase 1 — 3 origin-touching faces (plane through origin, no snap needed):
 *   front view  (Z+) → front face  Z=0 : v0,v1,v2,v3
 *   top view    (Y+) → bottom face Y=0 : v0,v1,v5,v4
 *   right view  (X+) → left face   X=0 : v0,v3,v7,v4
 *
 * Phase 2 — 3 opposite faces (startPoint set to existing vertex → plane at depth):
 *   front view  (Z+) → back face   Z=5 : v4,v5,v6,v7
 *   top view    (Y+) → top face    Y=3 : v3,v2,v6,v7
 *   left view   (X-) → right face  X=4 : v1,v2,v6,v5
 *
 * Result: 12 edges, 8 vertices, 6 faces — closed manifold solid, volume=60.
 */

import { Vector3, Ray, Scene, Quaternion, Vector2 } from 'three';
import { LineTool } from '../LineTool';
import { TopologyGraph } from '../TopologyGraph';
import { InferenceEngine } from '../inference';
import { GeometryRenderer } from '../GeometryRenderer';
import type { CameraRef } from '../inference';
import type { ViewportEventContext } from '../Viewport';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeCameraRef(eye: Vector3): CameraRef {
  const q = new Quaternion();
  const forward = eye.clone().negate().normalize();
  const up = Math.abs(forward.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(forward, up).normalize();
  const realUp = new Vector3().crossVectors(right, forward);
  const m11 = right.x, m12 = realUp.x, m13 = -forward.x;
  const m21 = right.y, m22 = realUp.y, m23 = -forward.y;
  const m31 = right.z, m32 = realUp.z, m33 = -forward.z;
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
    position: eye.clone(), quaternion: q,
    projectionMatrix: { elements: new Float32Array(16) },
    matrixWorldInverse: { elements: new Float32Array(16) },
    type: 'OrthographicCamera',
  };
  return { get current() { return cam as any; } };
}

/**
 * Project a world point through the camera to get its NDC.
 * Uses the same quaternion-based camera as makeCameraRef.
 * For ortho cameras the projection is a simple dot against camera axes.
 */
function worldToNdc(eye: Vector3, target: Vector3): Vector2 {
  const forward = eye.clone().negate().normalize();
  const up = Math.abs(forward.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(forward, up).normalize();
  const realUp = new Vector3().crossVectors(right, forward);
  // Vector from eye to target projected onto camera right/up axes
  const toTarget = target.clone().sub(eye);
  const ndcX = toTarget.dot(right);
  const ndcY = toTarget.dot(realUp);
  // Normalize by distance so NDC is in a consistent range
  const dist = eye.length();
  return new Vector2(ndcX / dist, ndcY / dist);
}

function makeCtx(eye: Vector3, target: Vector3): ViewportEventContext {
  const dir = target.clone().sub(eye).normalize();
  return {
    ray: new Ray(eye.clone(), dir),
    ndc: worldToNdc(eye, target),
    originalEvent: { button: 0 } as MouseEvent,
  } as unknown as ViewportEventContext;
}

function makeTool(graph: TopologyGraph, eye: Vector3): LineTool {
  const cameraRef = makeCameraRef(eye);
  const inference = new InferenceEngine(graph, cameraRef, () => 800, () => 600);
  const geoRenderer = { markDirty: () => {} } as unknown as GeometryRenderer;
  return new LineTool(new Scene(), graph, inference, geoRenderer, cameraRef);
}

/**
 * Draw a closed rectangle A→B→C→D→A via 5 mouse-down events.
 */
function drawRect(
  tool: LineTool, eye: Vector3,
  A: Vector3, B: Vector3, C: Vector3, D: Vector3
): void {
  tool.onMouseDown(makeCtx(eye, A));
  tool.onMouseDown(makeCtx(eye, B));
  tool.onMouseDown(makeCtx(eye, C));
  tool.onMouseDown(makeCtx(eye, D));
  tool.onMouseDown(makeCtx(eye, A));
}

/**
 * Draw a closed rectangle where A is an EXISTING vertex at a depth offset
 * from origin (e.g. Z=5, Y=3, X=4).
 *
 * In real usage the user snaps to that vertex on first click, which sets
 * startPoint = A and locks the camera-facing plane to pass through A.
 * In tests the inference projection matrix is zeroed so snap doesn't fire —
 * we simulate it by setting startPoint directly before the remaining clicks.
 */
function drawRectFromExisting(
  tool: LineTool, eye: Vector3,
  A: Vector3, B: Vector3, C: Vector3, D: Vector3
): void {
  (tool as any).startPoint = A.clone();
  (tool as any).startNdc = worldToNdc(eye, A);
  (tool as any).previewLine.visible = true;
  tool.onMouseDown(makeCtx(eye, B));
  tool.onMouseDown(makeCtx(eye, C));
  tool.onMouseDown(makeCtx(eye, D));
  tool.onMouseDown(makeCtx(eye, A));
}

// ─── Box geometry: W=4 (X), H=3 (Y), D=5 (Z) ─────────────────────────────────
const W = 4, H = 3, D = 5;

//  v0──v1      v4──v5
//  │    │  →   │    │
//  v3──v2      v7──v6
//  (Z=0)       (Z=5)

const v0 = new Vector3(0, 0, 0), v1 = new Vector3(W, 0, 0);
const v2 = new Vector3(W, H, 0), v3 = new Vector3(0, H, 0);
const v4 = new Vector3(0, 0, D), v5 = new Vector3(W, 0, D);
const v6 = new Vector3(W, H, D), v7 = new Vector3(0, H, D);

// ─── Individual face tests ────────────────────────────────────────────────────

describe('3D box — individual faces', () => {

  it('front face (Z=0) from front view: 4 edges, 4 verts, 1 face, all Z≈0', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(0, 0, 15);
    drawRect(makeTool(graph, eye), eye, v0, v1, v2, v3);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.z)).toBeLessThan(0.01);
  });

  it('bottom face (Y=0) from top view: 4 edges, 4 verts, 1 face, all Y≈0', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(0, 15, 0);
    drawRect(makeTool(graph, eye), eye, v0, v1, v5, v4);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.y)).toBeLessThan(0.01);
  });

  it('left face (X=0) from right view: 4 edges, 4 verts, 1 face, all X≈0', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(15, 0, 0);
    drawRect(makeTool(graph, eye), eye, v0, v3, v7, v4);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.x)).toBeLessThan(0.01);
  });

  it('back face (Z=5) from front view via snap-to-v4: 4 edges, 4 verts, all Z≈5', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(0, 0, 15);
    drawRectFromExisting(makeTool(graph, eye), eye, v4, v5, v6, v7);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.z - D)).toBeLessThan(0.01);
  });

  it('top face (Y=3) from top view via snap-to-v3: 4 edges, 4 verts, all Y≈3', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(0, 15, 0);
    drawRectFromExisting(makeTool(graph, eye), eye, v3, v2, v6, v7);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.y - H)).toBeLessThan(0.01);
  });

  it('right face (X=4) from left view via snap-to-v1: 4 edges, 4 verts, all X≈4', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(-15, 0, 0);
    drawRectFromExisting(makeTool(graph, eye), eye, v1, v2, v6, v5);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.x - W)).toBeLessThan(0.01);
  });
});

// ─── Complete 3D box ──────────────────────────────────────────────────────────

describe('3D box — complete solid drawn across 6 views', () => {
  let graph: TopologyGraph;

  beforeEach(() => {
    graph = new TopologyGraph();
    const frontEye = new Vector3(0,   0,  15);
    const topEye   = new Vector3(0,  15,   0);
    const rightEye = new Vector3( 15,  0,   0);
    const leftEye  = new Vector3(-15,  0,   0);

    // Phase 1: origin-touching faces
    drawRect(makeTool(graph, frontEye), frontEye, v0, v1, v2, v3); // front  Z=0
    drawRect(makeTool(graph, topEye),   topEye,   v0, v1, v5, v4); // bottom Y=0
    drawRect(makeTool(graph, rightEye), rightEye, v0, v3, v7, v4); // left   X=0

    // Phase 2: opposite faces — snap to existing vertex to lock plane depth
    drawRectFromExisting(makeTool(graph, frontEye), frontEye, v4, v5, v6, v7); // back  Z=5
    drawRectFromExisting(makeTool(graph, topEye),   topEye,   v3, v2, v6, v7); // top   Y=3
    drawRectFromExisting(makeTool(graph, leftEye),  leftEye,  v1, v2, v6, v5); // right X=4
  });

  it('has exactly 8 vertices', () => {
    expect(graph.getVertexCount()).toBe(8);
  });

  it('has exactly 12 edges', () => {
    expect(graph.getEdgeCount()).toBe(12);
  });

  it('has exactly 6 faces', () => {
    expect(graph.getFaceCount()).toBe(6);
  });

  it('all 8 corners are present', () => {
    for (const e of [v0, v1, v2, v3, v4, v5, v6, v7]) {
      const found = graph.getAllVertices().some(
        v => Math.abs(v.x - e.x) < 0.01 &&
             Math.abs(v.y - e.y) < 0.01 &&
             Math.abs(v.z - e.z) < 0.01
      );
      expect(found).toBe(true);
    }
  });

  it('is manifold — every edge shared by exactly 2 faces', () => {
    expect(graph.isManifold()).toBe(true);
  });

  it('has no naked edges', () => {
    expect(graph.getNakedEdges()).toHaveLength(0);
  });

  it('isSolid() returns true', () => {
    expect(graph.isSolid()).toBe(true);
  });
});

// ─── Iso / Perspective view rectangles ───────────────────────────────────────
//
// Iso/perspective uses the ground plane (Y=const) for horizontal drawing,
// and switches to a vertical camera-facing plane when movement is >70% vertical.

describe('3D rectangle — iso/perspective views', () => {

  // Ground-plane rect on Y=0 from isometric view
  it('iso: ground-plane rect (Y=0) — 4 edges, 4 verts, 1 face, all Y≈0', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(10, 10, 10);
    const A = new Vector3(0, 0, 0), B = new Vector3(4, 0, 0);
    const C = new Vector3(4, 0, 5), D = new Vector3(0, 0, 5);
    drawRect(makeTool(graph, eye), eye, A, B, C, D);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.y)).toBeLessThan(0.05);
  });

  // Ground-plane rect on Y=0 from perspective view
  it('perspective: ground-plane rect (Y=0) — 4 edges, 4 verts, 1 face, all Y≈0', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(8, 8, 8);
    const A = new Vector3(0, 0, 0), B = new Vector3(4, 0, 0);
    const C = new Vector3(4, 0, 5), D = new Vector3(0, 0, 5);
    drawRect(makeTool(graph, eye), eye, A, B, C, D);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.y)).toBeLessThan(0.05);
  });

  // Elevated ground-plane rect on Y=3 from iso — snap to existing vertex locks plane
  it('iso: elevated ground-plane rect (Y=3) via snap — all Y≈3', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(10, 10, 10);
    const A = new Vector3(0, 3, 0), B = new Vector3(4, 3, 0);
    const C = new Vector3(4, 3, 5), D = new Vector3(0, 3, 5);
    drawRectFromExisting(makeTool(graph, eye), eye, A, B, C, D);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    for (const v of graph.getAllVertices()) expect(Math.abs(v.y - 3)).toBeLessThan(0.05);
  });

  // Vertical-inference: iso view.
  // A→B moves mostly upward on screen (Y changes, X/Z don't) → screenDy > screenDx
  // → vertical plane activates. Assert Y spans 0→3.
  it('iso: vertical-inference — 4 edges, 4 verts, 1 face, Y spans 0→3', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(10, 10, 10);
    // Purely vertical rect: X=0, Z=0, Y goes 0→3
    const A = new Vector3(0, 0, 0), B = new Vector3(0, 3, 0);
    const C = new Vector3(0, 3, 0), D = new Vector3(0, 0, 0); // degenerate fallback
    // Use a real vertical rect: A bottom-left, B top-left, C top-right, D bottom-right
    const A2 = new Vector3(0, 0, 0), B2 = new Vector3(0, 3, 0);
    const C2 = new Vector3(2, 3, 0), D2 = new Vector3(2, 0, 0);
    drawRectFromExisting(makeTool(graph, eye), eye, A2, B2, C2, D2);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    const ys = graph.getAllVertices().map(v => v.y);
    expect(Math.min(...ys)).toBeLessThan(0.1);
    expect(Math.max(...ys)).toBeGreaterThan(2.5);
  });

  // Vertical-inference: perspective view.
  it('perspective: vertical-inference — 4 edges, 4 verts, 1 face, Y spans 0→3', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(8, 8, 8);
    const A = new Vector3(0, 0, 0), B = new Vector3(0, 3, 0);
    const C = new Vector3(2, 3, 0), D = new Vector3(2, 0, 0);
    drawRectFromExisting(makeTool(graph, eye), eye, A, B, C, D);
    expect(graph.getEdgeCount()).toBe(4);
    expect(graph.getVertexCount()).toBe(4);
    expect(graph.getFaceCount()).toBe(1);
    const ys = graph.getAllVertices().map(v => v.y);
    expect(Math.min(...ys)).toBeLessThan(0.1);
    expect(Math.max(...ys)).toBeGreaterThan(2.5);
  });

  // Edge deduplication: drawing the same rect twice must not create duplicates
  it('drawing the same rect twice shares vertices and edges (no duplicates)', () => {
    const graph = new TopologyGraph();
    const eye = new Vector3(0, 0, 15);
    drawRect(makeTool(graph, eye), eye, v0, v1, v2, v3);
    const edgesAfterFirst = graph.getEdgeCount();
    const vertsAfterFirst = graph.getVertexCount();
    drawRect(makeTool(graph, eye), eye, v0, v1, v2, v3);
    expect(graph.getEdgeCount()).toBe(edgesAfterFirst);
    expect(graph.getVertexCount()).toBe(vertsAfterFirst);
  });
});

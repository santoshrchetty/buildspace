/**
 * QuadTree — generic spatial index for 2D segments.
 *
 * Stores IndexedSegment references (not raw coordinates).
 * Uses parent-stays subdivision: segments spanning multiple children stay in parent.
 * Deduplication by segment ID (O(1), no floating-point issues).
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export type Pt = [number, number];

export interface Bounds {
  minX: number; minY: number;
  maxX: number; maxY: number;
}

export interface IndexedSegment {
  id: string;
  objectId: string;
  edgeIndex: number;
  a: Pt;
  b: Pt;
  bounds: Bounds;
  /** Original world coordinates (preserved for cross-plane snapping). */
  worldA?: [number, number, number];
  worldB?: [number, number, number];
}

// ─── QuadTree ─────────────────────────────────────────────────────────────────

const MAX_DEPTH = 8;
const MAX_ITEMS = 8;

class QTNode {
  bounds: Bounds;
  depth: number;
  items: IndexedSegment[] = [];
  children: QTNode[] | null = null;

  constructor(bounds: Bounds, depth = 0) {
    this.bounds = bounds;
    this.depth = depth;
  }

  insert(seg: IndexedSegment) {
    if (!overlaps(seg.bounds, this.bounds)) return;

    if (this.children) {
      // Parent-stays: only push to child if it fits entirely
      const child = this.findContainingChild(seg.bounds);
      if (child) { child.insert(seg); return; }
      // Spans multiple children — keep in parent
      this.items.push(seg);
      return;
    }

    this.items.push(seg);

    if (this.items.length > MAX_ITEMS && this.depth < MAX_DEPTH) {
      this.subdivide();
    }
  }

  query(rect: Bounds, out: IndexedSegment[]) {
    if (!overlaps(rect, this.bounds)) return;
    for (const seg of this.items) {
      if (overlaps(seg.bounds, rect)) out.push(seg);
    }
    if (this.children) {
      for (const c of this.children) c.query(rect, out);
    }
  }

  private findContainingChild(b: Bounds): QTNode | null {
    if (!this.children) return null;
    for (const c of this.children) {
      if (b.minX >= c.bounds.minX && b.maxX <= c.bounds.maxX &&
          b.minY >= c.bounds.minY && b.maxY <= c.bounds.maxY) {
        return c;
      }
    }
    return null;
  }

  private subdivide() {
    const { minX, minY, maxX, maxY } = this.bounds;
    const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
    this.children = [
      new QTNode({ minX, minY, maxX: mx, maxY: my }, this.depth + 1),
      new QTNode({ minX: mx, minY, maxX, maxY: my }, this.depth + 1),
      new QTNode({ minX, minY: my, maxX: mx, maxY }, this.depth + 1),
      new QTNode({ minX: mx, minY: my, maxX, maxY }, this.depth + 1),
    ];
    // Re-insert items — those fitting a child move down, others stay
    const kept: IndexedSegment[] = [];
    for (const item of this.items) {
      const child = this.findContainingChild(item.bounds);
      if (child) child.insert(item);
      else kept.push(item);
    }
    this.items = kept;
  }
}

export class QuadTree {
  private root: QTNode;
  private _nextId = 0;

  constructor(bounds: Bounds = { minX: -500, minY: -500, maxX: 500, maxY: 500 }) {
    this.root = new QTNode(bounds);
  }

  /** Insert an IndexedSegment. */
  insertSegment(seg: IndexedSegment) {
    this.root.insert(seg);
  }

  /** Convenience: insert a raw [Pt, Pt] pair (auto-generates ID). For ephemeral use (e.g. splitEdges). */
  insert(seg: [Pt, Pt]) {
    const id = `_anon_${this._nextId++}`;
    const bounds = segBounds(seg[0], seg[1]);
    this.root.insert({ id, objectId: '', edgeIndex: -1, a: seg[0], b: seg[1], bounds });
  }

  /** Query all segments overlapping a radius around a point. Deduplicates by ID. */
  queryRadius(pt: Pt, radius: number): IndexedSegment[] {
    const rect: Bounds = {
      minX: pt[0] - radius, minY: pt[1] - radius,
      maxX: pt[0] + radius, maxY: pt[1] + radius,
    };
    return this.queryRect(rect);
  }

  /** Query all segments overlapping a rectangle. Deduplicates by ID. */
  queryRect(rect: Bounds): IndexedSegment[] {
    const out: IndexedSegment[] = [];
    this.root.query(rect, out);
    return dedupeById(out);
  }
}

// ─── Scene-level spatial index ────────────────────────────────────────────────

import * as THREE from 'three';
import { usePlaneStore } from '@/store/planeStore';
import type { ObjectType, WallObject, ProfileObject } from '@/types';

let _cachedTree: QuadTree | null = null;
let _cachedVersion = -1;
let _cachedPlaneType: string | null = null;
let _cachedOffset = Number.NaN;

/**
 * Returns a QuadTree built from all scene objects on the active plane.
 * Rebuilds only when the scene version or active plane changes.
 * Each segment carries objectId and edgeIndex for reverse lookup.
 */
export function getSceneQuadTree(objects: ObjectType[], version: number): QuadTree {
  const { planeType, offset } = usePlaneStore.getState();

  if (_cachedTree && _cachedVersion === version && _cachedPlaneType === planeType && _cachedOffset === offset) {
    return _cachedTree;
  }

  const tree = new QuadTree();

  // Track which vertices have been inserted as coplanar segments
  // so we can add cross-plane endpoint-only entries for the rest
  const insertedVertexKeys = new Set<string>();

  for (const obj of objects) {
    if (!obj.visible) continue;
    if (obj.type === 'wall') {
      const w = obj as WallObject;
      const wA = new THREE.Vector3(w.start[0], 0, w.start[1]);
      const wB = new THREE.Vector3(w.end[0], 0, w.end[1]);
      const a = project(wA, planeType, offset);
      const b = project(wB, planeType, offset);
      if (a && b) {
        tree.insertSegment({ id: `${w.id}_0`, objectId: w.id, edgeIndex: 0, a, b, bounds: segBounds(a, b), worldA: [wA.x, wA.y, wA.z], worldB: [wB.x, wB.y, wB.z] });
        insertedVertexKeys.add(`${w.id}_${a[0].toFixed(4)}_${a[1].toFixed(4)}`);
        insertedVertexKeys.add(`${w.id}_${b[0].toFixed(4)}_${b[1].toFixed(4)}`);
      }
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      const worldPts = getProfileWorldPts(p);
      if (worldPts.length < 2) continue;
      const count = p.closed ? worldPts.length : worldPts.length - 1;
      for (let i = 0; i < count; i++) {
        const wA = worldPts[i];
        const wB = worldPts[(i + 1) % worldPts.length];
        const pa = project(wA, planeType, offset);
        const pb = project(wB, planeType, offset);
        if (pa && pb) {
          tree.insertSegment({ id: `${p.id}_${i}`, objectId: p.id, edgeIndex: i, a: pa, b: pb, bounds: segBounds(pa, pb), worldA: [wA.x, wA.y, wA.z], worldB: [wB.x, wB.y, wB.z] });
          insertedVertexKeys.add(`${p.id}_${pa[0].toFixed(4)}_${pa[1].toFixed(4)}`);
          insertedVertexKeys.add(`${p.id}_${pb[0].toFixed(4)}_${pb[1].toFixed(4)}`);
        }
      }
      // Insert cross-plane vertices as zero-length endpoint-only segments
      for (let i = 0; i < worldPts.length; i++) {
        const wp = worldPts[i];
        const uv = projectUV(wp, planeType);
        const key = `${p.id}_${uv[0].toFixed(4)}_${uv[1].toFixed(4)}`;
        if (insertedVertexKeys.has(key)) continue;
        // Zero-length segment — only useful for endpoint snapping
        const w3: [number, number, number] = [wp.x, wp.y, wp.z];
        tree.insertSegment({ id: `${p.id}_v${i}`, objectId: p.id, edgeIndex: -1, a: uv, b: uv, bounds: segBounds(uv, uv), worldA: w3, worldB: w3 });
        insertedVertexKeys.add(key);
      }
    }
  }

  _cachedTree = tree;
  _cachedVersion = version;
  _cachedPlaneType = planeType;
  _cachedOffset = offset;
  return tree;
}

/** Get world-space points for a profile (verticesWorld > points3d > legacy). */
function getProfileWorldPts(p: ProfileObject): THREE.Vector3[] {
  if (p.verticesWorld && p.verticesWorld.length >= 2) {
    return p.verticesWorld.map(pt => new THREE.Vector3(pt[0], pt[1], pt[2]));
  }
  if (p.points3d && p.points3d.length >= 2) {
    return p.points3d.map(pt => new THREE.Vector3(pt[0], pt[1], pt[2]));
  }
  if (p.shape === 'circle' && p.radius && p.plane) {
    const plane = p.plane;
    const segs = p.segments || 32;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segs; i++) {
      const angle = (i / segs) * Math.PI * 2;
      const u = Math.cos(angle) * p.radius;
      const v = Math.sin(angle) * p.radius;
      pts.push(new THREE.Vector3(
        plane.origin[0] + u * plane.xAxis[0] + v * plane.yAxis[0],
        plane.origin[1] + u * plane.xAxis[1] + v * plane.yAxis[1],
        plane.origin[2] + u * plane.xAxis[2] + v * plane.yAxis[2],
      ));
    }
    return pts;
  }
  if (p.shape === 'circle' && p.radius) {
    const segs = p.segments || 32;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segs; i++) {
      const angle = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(
        p.position[0] + Math.cos(angle) * p.radius,
        p.position[1],
        p.position[2] + Math.sin(angle) * p.radius,
      ));
    }
    return pts;
  }
  if (!p.points || p.points.length < 2) return [];
  const isOpen = !p.closed && p.shape === 'polygon' && p.extrudeHeight === 0;
  const rotation = isOpen
    ? new THREE.Euler(...p.rotation)
    : new THREE.Euler(-Math.PI / 2 + p.rotation[0], p.rotation[1], p.rotation[2]);
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...p.position),
    new THREE.Quaternion().setFromEuler(rotation),
    new THREE.Vector3(...p.scale)
  );
  return p.points.map((pt) => {
    const local = isOpen ? new THREE.Vector3(pt[0], 0, pt[1]) : new THREE.Vector3(pt[0], -pt[1], 0);
    return local.applyMatrix4(matrix);
  });
}

/** Invalidate the cached tree (call after any object mutation). */
export function invalidateSceneTree() {
  _cachedTree = null;
  _cachedVersion = -1;
  _cachedPlaneType = null;
  _cachedOffset = Number.NaN;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function segBounds(a: Pt, b: Pt): Bounds {
  return {
    minX: Math.min(a[0], b[0]),
    minY: Math.min(a[1], b[1]),
    maxX: Math.max(a[0], b[0]),
    maxY: Math.max(a[1], b[1]),
  };
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
}

function dedupeById(segs: IndexedSegment[]): IndexedSegment[] {
  const seen = new Set<string>();
  return segs.filter(s => {
    if (seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
}

/** Max distance from active plane for coplanar snaps (edges, midpoints, nearest). */
const COPLANAR_TOL = 1.5;

function planeDistance(wp: THREE.Vector3, planeType: string, offset: number): number {
  if (planeType === 'xy') return Math.abs(wp.y - offset);  // ground: normal = Three.js +Y
  if (planeType === 'xz') return Math.abs(wp.z - offset);  // front:  normal = Three.js +Z
  return Math.abs(wp.x - offset);                           // side:   normal = Three.js +X
}

function projectUV(wp: THREE.Vector3, planeType: string): Pt {
  if (planeType === 'xy') return [wp.x, wp.z];   // ground: u=X, v=Y(depth=Three.js Z)
  if (planeType === 'xz') return [wp.x, wp.y];   // front:  u=X, v=Z(up=Three.js Y)
  return [wp.z, wp.y];                            // side:   u=Y(depth=Three.js Z), v=Z(up=Three.js Y)
}

function project(wp: THREE.Vector3, planeType: string, offset: number): Pt | null {
  if (planeDistance(wp, planeType, offset) > COPLANAR_TOL) return null;
  return projectUV(wp, planeType);
}

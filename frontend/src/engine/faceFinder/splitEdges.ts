/**
 * splitEdges — finds all edge-edge intersections and splits edges at those points.
 * Uses a QuadTree for spatial pre-filtering (O(n log n) average vs O(n²) brute force).
 */

import type { Pt } from './collectEdges';
import { QuadTree, type IndexedSegment } from '../quadTree';

export interface SplitEdge {
  a: Pt;
  b: Pt;
}

const EPS = 1e-6;

/**
 * Split all edges at their mutual intersection points.
 * Uses QuadTree to avoid testing every pair.
 */
export function splitAtIntersections(edges: SplitEdge[]): SplitEdge[] {
  if (edges.length === 0) return [];

  // Build QuadTree from edge AABBs
  const qt = new QuadTree(computeBounds(edges));
  for (const e of edges) qt.insert([e.a, e.b]);

  // For each edge, find intersections with nearby edges
  const splits: number[][] = edges.map(() => []);

  for (let i = 0; i < edges.length; i++) {
    const ei = edges[i];
    const nearby = qt.queryRect(edgeBounds(ei, EPS));

    for (const hit of nearby) {
      // Skip self (same endpoints)
      if (ptEq(hit.a, ei.a) && ptEq(hit.b, ei.b)) continue;
      if (ptEq(hit.a, ei.b) && ptEq(hit.b, ei.a)) continue;

      const ix = segSegIntersect(ei.a, ei.b, hit.a, hit.b);
      if (ix && ix.t > EPS && ix.t < 1 - EPS) {
        splits[i].push(ix.t);
      }
    }
  }

  // Split each edge at collected t-values
  const result: SplitEdge[] = [];
  for (let i = 0; i < edges.length; i++) {
    const ts = [0, ...splits[i], 1].sort((a, b) => a - b);
    const unique = [ts[0]];
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - unique[unique.length - 1] > EPS) unique.push(ts[k]);
    }
    for (let k = 0; k < unique.length - 1; k++) {
      const a = lerp(edges[i].a, edges[i].b, unique[k]);
      const b = lerp(edges[i].a, edges[i].b, unique[k + 1]);
      if (dist(a, b) > EPS) result.push({ a, b });
    }
  }

  return result;
}

// --- Helpers ---

function segSegIntersect(a1: Pt, a2: Pt, b1: Pt, b2: Pt): { t: number; u: number } | null {
  const dx1 = a2[0] - a1[0], dy1 = a2[1] - a1[1];
  const dx2 = b2[0] - b1[0], dy2 = b2[1] - b1[1];
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < EPS) return null;
  const t = ((b1[0] - a1[0]) * dy2 - (b1[1] - a1[1]) * dx2) / denom;
  const u = ((b1[0] - a1[0]) * dy1 - (b1[1] - a1[1]) * dx1) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  return { t: Math.max(0, Math.min(1, t)), u: Math.max(0, Math.min(1, u)) };
}

function lerp(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function dist(a: Pt, b: Pt): number {
  return Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
}

function ptEq(a: Pt, b: Pt): boolean {
  return Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
}

function edgeBounds(e: SplitEdge, pad: number) {
  return {
    minX: Math.min(e.a[0], e.b[0]) - pad,
    minY: Math.min(e.a[1], e.b[1]) - pad,
    maxX: Math.max(e.a[0], e.b[0]) + pad,
    maxY: Math.max(e.a[1], e.b[1]) + pad,
  };
}

function computeBounds(edges: SplitEdge[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const e of edges) {
    minX = Math.min(minX, e.a[0], e.b[0]);
    minY = Math.min(minY, e.a[1], e.b[1]);
    maxX = Math.max(maxX, e.a[0], e.b[0]);
    maxY = Math.max(maxY, e.a[1], e.b[1]);
  }
  const pad = 10;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

/**
 * planarGraph — builds a directed half-edge graph from split edges
 * and traces minimal cycles (faces) using "next CW edge" traversal.
 *
 * This module is completely plane-agnostic. It operates on 2D UV coordinates.
 */

import type { SplitEdge } from './splitEdges';

type Pt = [number, number];

const EPS = 1e-6;
/** Quantization factor for node deduplication. */
const QUANT = 1000;

interface GraphNode {
  pt: Pt;
  edges: { target: number; angle: number }[];
}

/**
 * Build a planar graph from split edges and trace the minimal face
 * enclosing the given seed point (in UV space).
 */
export function traceEnclosingFace(splitEdges: SplitEdge[], seedUV: Pt): Pt[] | null {
  const nodes = buildGraph(splitEdges);
  if (nodes.length < 3) return null;
  return findFaceAroundSeed(nodes, seedUV);
}

// --- Graph building ---

function buildGraph(edges: SplitEdge[]): GraphNode[] {
  const pointMap = new Map<string, number>();
  const nodes: GraphNode[] = [];

  function getNodeIdx(pt: Pt): number {
    const key = `${Math.round(pt[0] * QUANT)},${Math.round(pt[1] * QUANT)}`;
    if (pointMap.has(key)) return pointMap.get(key)!;
    const idx = nodes.length;
    pointMap.set(key, idx);
    nodes.push({ pt, edges: [] });
    return idx;
  }

  for (const edge of edges) {
    const ai = getNodeIdx(edge.a);
    const bi = getNodeIdx(edge.b);
    if (ai === bi) continue;

    const angleAB = Math.atan2(edge.b[1] - edge.a[1], edge.b[0] - edge.a[0]);
    const angleBA = Math.atan2(edge.a[1] - edge.b[1], edge.a[0] - edge.b[0]);

    nodes[ai].edges.push({ target: bi, angle: angleAB });
    nodes[bi].edges.push({ target: ai, angle: angleBA });
  }

  for (const node of nodes) {
    node.edges.sort((a, b) => a.angle - b.angle);
  }

  return nodes;
}

// --- Face tracing ---

function findFaceAroundSeed(nodes: GraphNode[], seed: Pt): Pt[] | null {
  // Find nearest edge to seed
  let bestFrom = -1, bestTo = -1, bestDist = Infinity;

  for (let i = 0; i < nodes.length; i++) {
    for (const e of nodes[i].edges) {
      const d = ptSegDist(seed, nodes[i].pt, nodes[e.target].pt);
      if (d < bestDist) {
        bestDist = d;
        bestFrom = i;
        bestTo = e.target;
      }
    }
  }

  if (bestFrom < 0) return null;

  // Determine which directed edge has seed on its left
  const fromPt = nodes[bestFrom].pt;
  const toPt = nodes[bestTo].pt;
  const cross = (toPt[0] - fromPt[0]) * (seed[1] - fromPt[1])
              - (toPt[1] - fromPt[1]) * (seed[0] - fromPt[0]);

  let startFrom = bestFrom, startTo = bestTo;
  if (cross < 0) { startFrom = bestTo; startTo = bestFrom; }

  const face = traceCycle(nodes, startFrom, startTo);
  if (!face) return null;

  const polygon = face.map(idx => nodes[idx].pt);
  if (!pointInPolygon(seed, polygon)) return null;

  return polygon;
}

/**
 * Trace a minimal face by always picking the next CW edge at each node.
 * Finds the face to the LEFT of the directed edge (from → to).
 */
function traceCycle(nodes: GraphNode[], startFrom: number, startTo: number): number[] | null {
  const path: number[] = [startFrom];
  let prev = startFrom, curr = startTo;
  const maxSteps = nodes.length + 1;

  for (let step = 0; step < maxSteps; step++) {
    path.push(curr);
    if (curr === startFrom && step > 0) return path.slice(0, -1);

    const node = nodes[curr];
    const incomingAngle = Math.atan2(
      nodes[prev].pt[1] - node.pt[1],
      nodes[prev].pt[0] - node.pt[0]
    );

    // Next CW edge: first edge with angle > incoming
    let nextIdx = -1;
    for (let i = 0; i < node.edges.length; i++) {
      if (node.edges[i].angle > incomingAngle + EPS) { nextIdx = i; break; }
    }
    if (nextIdx === -1) nextIdx = 0; // wrap

    prev = curr;
    curr = node.edges[nextIdx].target;
  }

  return null;
}

// --- Geometry helpers ---

function ptSegDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
}

function dist(a: Pt, b: Pt): number {
  return Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
}

function pointInPolygon(pt: Pt, polygon: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    if ((yi > pt[1]) !== (yj > pt[1]) &&
      pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Canonical polygon key — rotation-invariant, direction-invariant.
 * Used for deduplication of detected faces.
 */
export function polygonKey(pts: Pt[]): string {
  const rounded = pts.map(p => `${Math.round(p[0] * QUANT)},${Math.round(p[1] * QUANT)}`);
  let min = rounded.join('|');
  for (let i = 1; i < rounded.length; i++) {
    const rot = [...rounded.slice(i), ...rounded.slice(0, i)].join('|');
    if (rot < min) min = rot;
  }
  const rev = [...rounded].reverse();
  let minRev = rev.join('|');
  for (let i = 1; i < rev.length; i++) {
    const rot = [...rev.slice(i), ...rev.slice(0, i)].join('|');
    if (rot < minRev) minRev = rot;
  }
  return min < minRev ? min : minRev;
}

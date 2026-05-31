/**
 * Face Finder — detects closed regions formed by intersecting 2D geometry.
 *
 * Algorithm:
 * 1. Collect all 2D edges (lines, walls, profiles, circles approximated as segments)
 * 2. Find all intersection points and split edges at those points
 * 3. Build a planar graph (nodes + directed half-edges)
 * 4. From a seed point, find the enclosing minimal cycle using the "next CCW edge" traversal
 */

import type { ObjectType, WallObject, ProfileObject } from '@/types';

type Pt = [number, number];

interface Edge {
  a: Pt;
  b: Pt;
}

interface GraphNode {
  pt: Pt;
  edges: { target: number; angle: number }[]; // index into nodes array
}

const EPS = 1e-6;

// --- Public API ---

/**
 * Given all scene objects and a seed point, find the smallest closed polygon
 * surrounding that point. Returns null if no enclosing face found.
 */
export function findEnclosingFace(objects: ObjectType[], seedPoint: Pt): Pt[] | null {
  // 1. Collect raw edges
  const rawEdges = collectEdges(objects);
  if (rawEdges.length === 0) return null;

  // 2. Split at intersections
  const splitEdges = splitAtIntersections(rawEdges);
  if (splitEdges.length === 0) return null;

  // 3. Build planar graph
  const { nodes } = buildGraph(splitEdges);
  if (nodes.length < 3) return null;

  // 4. Find enclosing face
  return traceEnclosingFace(nodes, seedPoint);
}

// --- Edge collection ---

function collectEdges(objects: ObjectType[]): Edge[] {
  const edges: Edge[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;

    if (obj.type === 'wall') {
      const w = obj as WallObject;
      edges.push({ a: w.start, b: w.end });
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      if (p.shape === 'circle' && p.radius) {
        const segs = p.segments || 32;
        for (let i = 0; i < segs; i++) {
          const a1 = (i / segs) * Math.PI * 2;
          const a2 = ((i + 1) / segs) * Math.PI * 2;
          edges.push({
            a: [p.position[0] + Math.cos(a1) * p.radius, p.position[2] + Math.sin(a1) * p.radius],
            b: [p.position[0] + Math.cos(a2) * p.radius, p.position[2] + Math.sin(a2) * p.radius],
          });
        }
      } else if (p.points && p.points.length >= 2) {
        const count = p.closed ? p.points.length : p.points.length - 1;
        for (let i = 0; i < count; i++) {
          const j = (i + 1) % p.points.length;
          edges.push({
            a: [p.points[i][0] + p.position[0], p.points[i][1] + p.position[2]],
            b: [p.points[j][0] + p.position[0], p.points[j][1] + p.position[2]],
          });
        }
      }
    }
  }

  return edges;
}

// --- Intersection splitting ---

function splitAtIntersections(edges: Edge[]): Edge[] {
  // For each edge, collect all t-values where other edges cross it
  const splits: number[][] = edges.map(() => []);

  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const ix = segSegIntersect(edges[i].a, edges[i].b, edges[j].a, edges[j].b);
      if (ix) {
        if (ix.t > EPS && ix.t < 1 - EPS) splits[i].push(ix.t);
        if (ix.u > EPS && ix.u < 1 - EPS) splits[j].push(ix.u);
      }
    }
  }

  const result: Edge[] = [];
  for (let i = 0; i < edges.length; i++) {
    const ts = [0, ...splits[i], 1].sort((a, b) => a - b);
    // Deduplicate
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

// --- Graph building ---

function buildGraph(edges: Edge[]): { nodes: GraphNode[] } {
  const pointMap = new Map<string, number>();
  const nodes: GraphNode[] = [];

  function getNodeIdx(pt: Pt): number {
    // Quantize to avoid floating point duplicates
    const key = `${Math.round(pt[0] * 1000)},${Math.round(pt[1] * 1000)}`;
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

  // Sort edges at each node by angle
  for (const node of nodes) {
    node.edges.sort((a, b) => a.angle - b.angle);
  }

  return { nodes };
}

// --- Face tracing ---

function traceEnclosingFace(nodes: GraphNode[], seed: Pt): Pt[] | null {
  // Find the nearest edge to the seed point, then trace the face on the side containing the seed
  let bestEdge: { from: number; to: number } | null = null;
  let bestDist = Infinity;

  for (let i = 0; i < nodes.length; i++) {
    for (const e of nodes[i].edges) {
      const d = ptSegDist(seed, nodes[i].pt, nodes[e.target].pt);
      if (d < bestDist) {
        bestDist = d;
        bestEdge = { from: i, to: e.target };
      }
    }
  }

  if (!bestEdge) return null;

  // Determine which directed edge to start with (the one with seed on its left)
  const fromPt = nodes[bestEdge.from].pt;
  const toPt = nodes[bestEdge.to].pt;
  const cross = (toPt[0] - fromPt[0]) * (seed[1] - fromPt[1]) - (toPt[1] - fromPt[1]) * (seed[0] - fromPt[0]);

  let startFrom = bestEdge.from;
  let startTo = bestEdge.to;
  if (cross < 0) {
    // Seed is on the right, flip direction
    startFrom = bestEdge.to;
    startTo = bestEdge.from;
  }

  // Trace using "always turn right" (next CW edge at each node)
  const face = traceCycle(nodes, startFrom, startTo);
  if (!face) return null;

  // Verify seed is inside the polygon
  const polygon = face.map((idx) => nodes[idx].pt);
  if (!pointInPolygon(seed, polygon)) return null;

  return polygon;
}

/**
 * Trace a minimal face by always picking the next CW edge at each node.
 * This finds the face to the LEFT of the directed edge (from → to).
 */
function traceCycle(nodes: GraphNode[], startFrom: number, startTo: number): number[] | null {
  const path: number[] = [startFrom];
  let prev = startFrom;
  let curr = startTo;
  const maxSteps = nodes.length + 1;

  for (let step = 0; step < maxSteps; step++) {
    path.push(curr);
    if (curr === startFrom && step > 0) {
      return path.slice(0, -1); // complete cycle
    }

    // Find the edge we arrived from (curr → prev direction)
    const node = nodes[curr];
    const incomingAngle = Math.atan2(nodes[prev].pt[1] - node.pt[1], nodes[prev].pt[0] - node.pt[0]);

    // Find next CW edge (the one just after incoming in sorted order)
    let nextIdx = -1;
    for (let i = 0; i < node.edges.length; i++) {
      if (node.edges[i].angle > incomingAngle + EPS) {
        nextIdx = i;
        break;
      }
    }
    if (nextIdx === -1) nextIdx = 0; // wrap around

    const next = node.edges[nextIdx].target;
    prev = curr;
    curr = next;
  }

  return null; // no cycle found
}

// --- Geometry helpers ---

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

function ptSegDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < EPS) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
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

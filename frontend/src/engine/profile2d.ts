/**
 * Topology-based 2D profile system.
 *
 * Architecture:
 *   Vertices (shared, referenced by ID)
 *   Edges (line, arc, circle, chamfer, fillet — reference vertex IDs)
 *   Profile (ordered edge list + vertex store)
 *
 * Tessellation is a rendering/triangulation step, never the source of truth.
 */

import { v4 as uuid } from 'uuid';

// ─── Core types ───────────────────────────────────────────────────────────────

export type VertexId = string;
export type EdgeId = string;

export interface Vertex2D {
  id: VertexId;
  position: [number, number];
}

export interface LineEdge {
  id: EdgeId;
  type: 'line';
  startVertexId: VertexId;
  endVertexId: VertexId;
}

export interface ArcEdge {
  id: EdgeId;
  type: 'arc';
  startVertexId: VertexId;
  endVertexId: VertexId;
  center: [number, number];
  clockwise: boolean;
}

export interface CircleEdge {
  id: EdgeId;
  type: 'circle';
  centerVertexId: VertexId;
  radius: number;
}

export interface ChamferEdge {
  id: EdgeId;
  type: 'chamfer';
  startVertexId: VertexId;
  endVertexId: VertexId;
}

export interface FilletEdge {
  id: EdgeId;
  type: 'fillet';
  startVertexId: VertexId;
  endVertexId: VertexId;
  center: [number, number];
  radius: number;
  clockwise: boolean;
}

export type Edge2D = LineEdge | ArcEdge | CircleEdge | ChamferEdge | FilletEdge;

export interface Profile2D {
  id: string;
  vertices: { [id: VertexId]: Vertex2D };
  edges: Edge2D[];
  closed: boolean;
  position: [number, number];
}

// ─── Vertex helpers ───────────────────────────────────────────────────────────

function createVertex(pos: [number, number]): Vertex2D {
  return { id: uuid(), position: pos };
}

/** Get vertex position from profile, throws if missing. */
export function getVertex(profile: Profile2D, id: VertexId): [number, number] {
  const v = profile.vertices[id];
  if (!v) throw new Error(`Vertex ${id} not found`);
  return v.position;
}

/** Move a vertex — all connected edges update automatically. */
export function moveVertex(profile: Profile2D, id: VertexId, position: [number, number]): Profile2D {
  const v = profile.vertices[id];
  if (!v) return profile;
  return {
    ...profile,
    vertices: { ...profile.vertices, [id]: { ...v, position } },
  };
}

/** Get edge start/end positions (for non-circle edges). */
export function getEdgeEndpoints(profile: Profile2D, edge: Edge2D): { start: [number, number]; end: [number, number] } | null {
  if (edge.type === 'circle') return null;
  return {
    start: getVertex(profile, edge.startVertexId),
    end: getVertex(profile, edge.endVertexId),
  };
}

// ─── Tessellation ─────────────────────────────────────────────────────────────

const DEFAULT_ARC_SEGMENTS = 16;

/** Tessellate a profile into a polygon (array of [u, v] points). */
export function tessellateProfile(profile: Profile2D, segments = DEFAULT_ARC_SEGMENTS): [number, number][] {
  if (profile.edges.length === 0) return [];

  // Single circle
  if (profile.edges.length === 1 && profile.edges[0].type === 'circle') {
    const c = profile.edges[0] as CircleEdge;
    const center = getVertex(profile, c.centerVertexId);
    return tessellateCircle(center, c.radius, segments * 2);
  }

  const points: [number, number][] = [];

  for (let i = 0; i < profile.edges.length; i++) {
    const edge = profile.edges[i];
    if (edge.type === 'circle') continue;

    const start = getVertex(profile, edge.startVertexId);
    const end = getVertex(profile, edge.endVertexId);

    if (i === 0) points.push(start);

    if (edge.type === 'line' || edge.type === 'chamfer') {
      points.push(end);
    } else if (edge.type === 'arc' || edge.type === 'fillet') {
      const arcPts = tessellateArc(start, end, edge.center, edgeRadius(profile, edge), edge.clockwise, segments);
      points.push(...arcPts);
    }
  }

  // Remove duplicate closing point
  if (profile.closed && points.length > 1) {
    const first = points[0], last = points[points.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-4 && Math.abs(first[1] - last[1]) < 1e-4) {
      points.pop();
    }
  }

  return points;
}

/** Tessellate and apply world position offset. */
export function tessellateProfileWorld(profile: Profile2D, segments = DEFAULT_ARC_SEGMENTS): [number, number][] {
  return tessellateProfile(profile, segments).map(p => [p[0] + profile.position[0], p[1] + profile.position[1]]);
}

/** Tessellate a single edge. Returns points NOT including start. */
export function tessellateEdge(profile: Profile2D, edge: Edge2D, segments = DEFAULT_ARC_SEGMENTS): [number, number][] {
  if (edge.type === 'circle') {
    const center = getVertex(profile, edge.centerVertexId);
    return tessellateCircle(center, edge.radius, segments * 2);
  }
  const start = getVertex(profile, edge.startVertexId);
  const end = getVertex(profile, edge.endVertexId);
  if (edge.type === 'line' || edge.type === 'chamfer') return [end];
  return tessellateArc(start, end, edge.center, edgeRadius(profile, edge), edge.clockwise, segments);
}

// ─── Profile construction ─────────────────────────────────────────────────────

/** Create a rectangular profile from two UV corners. */
export function createRectProfile(x1: number, z1: number, x2: number, z2: number): Profile2D {
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const hw = Math.abs(x2 - x1) / 2, hd = Math.abs(z2 - z1) / 2;

  const v0 = createVertex([-hw, -hd]);
  const v1 = createVertex([hw, -hd]);
  const v2 = createVertex([hw, hd]);
  const v3 = createVertex([-hw, hd]);

  return {
    id: '',
    vertices: { [v0.id]: v0, [v1.id]: v1, [v2.id]: v2, [v3.id]: v3 },
    edges: [
      { id: uuid(), type: 'line', startVertexId: v0.id, endVertexId: v1.id },
      { id: uuid(), type: 'line', startVertexId: v1.id, endVertexId: v2.id },
      { id: uuid(), type: 'line', startVertexId: v2.id, endVertexId: v3.id },
      { id: uuid(), type: 'line', startVertexId: v3.id, endVertexId: v0.id },
    ],
    closed: true,
    position: [cx, cz],
  };
}

/** Create a circular profile. */
export function createCircleProfile(cx: number, cz: number, radius: number): Profile2D {
  const center = createVertex([0, 0]);
  return {
    id: '',
    vertices: { [center.id]: center },
    edges: [{ id: uuid(), type: 'circle', centerVertexId: center.id, radius }],
    closed: true,
    position: [cx, cz],
  };
}

/** Create a profile from an ordered list of points (polygon/polyline). */
export function createPolygonProfile(points: [number, number][], closed: boolean, position: [number, number] = [0, 0]): Profile2D {
  const verts = points.map(p => createVertex(p));
  const vertices: { [id: string]: Vertex2D } = {};
  for (const v of verts) vertices[v.id] = v;

  const edgeCount = closed ? verts.length : verts.length - 1;
  const edges: Edge2D[] = [];
  for (let i = 0; i < edgeCount; i++) {
    edges.push({
      id: uuid(),
      type: 'line',
      startVertexId: verts[i].id,
      endVertexId: verts[(i + 1) % verts.length].id,
    });
  }

  return { id: uuid(), vertices, edges, closed, position };
}

// ─── Topology operations ──────────────────────────────────────────────────────

/**
 * Apply fillet at a corner vertex (shared between two line edges).
 * Splits the corner into two new vertices connected by a fillet arc.
 */
export function applyFillet(profile: Profile2D, cornerVertexId: VertexId, radius: number): Profile2D {
  const { prevEdgeIdx, nextEdgeIdx } = findCornerEdges(profile, cornerVertexId);
  if (prevEdgeIdx < 0 || nextEdgeIdx < 0) return profile;

  const prevEdge = profile.edges[prevEdgeIdx];
  const nextEdge = profile.edges[nextEdgeIdx];
  if (prevEdge.type !== 'line' || nextEdge.type !== 'line') return profile;

  const corner = getVertex(profile, cornerVertexId);
  const prevStart = getVertex(profile, prevEdge.startVertexId);
  const nextEnd = getVertex(profile, nextEdge.endVertexId);

  // Direction vectors from corner
  const d1: [number, number] = [prevStart[0] - corner[0], prevStart[1] - corner[1]];
  const d2: [number, number] = [nextEnd[0] - corner[0], nextEnd[1] - corner[1]];
  const len1 = Math.sqrt(d1[0] ** 2 + d1[1] ** 2);
  const len2 = Math.sqrt(d2[0] ** 2 + d2[1] ** 2);
  if (len1 < 1e-6 || len2 < 1e-6) return profile;

  const u1: [number, number] = [d1[0] / len1, d1[1] / len1];
  const u2: [number, number] = [d2[0] / len2, d2[1] / len2];

  const dot = u1[0] * u2[0] + u1[1] * u2[1];
  const halfAngle = Math.acos(Math.max(-1, Math.min(1, dot))) / 2;
  if (Math.abs(halfAngle) < 1e-4) return profile;

  const tangentDist = radius / Math.tan(halfAngle);
  if (tangentDist > len1 * 0.9 || tangentDist > len2 * 0.9) return profile;

  // New tangent vertices
  const t1Pos: [number, number] = [corner[0] + u1[0] * tangentDist, corner[1] + u1[1] * tangentDist];
  const t2Pos: [number, number] = [corner[0] + u2[0] * tangentDist, corner[1] + u2[1] * tangentDist];
  const vT1 = createVertex(t1Pos);
  const vT2 = createVertex(t2Pos);

  // Fillet center
  const bisector: [number, number] = [u1[0] + u2[0], u1[1] + u2[1]];
  const bisLen = Math.sqrt(bisector[0] ** 2 + bisector[1] ** 2);
  if (bisLen < 1e-6) return profile;
  const centerDist = radius / Math.sin(halfAngle);
  const center: [number, number] = [
    corner[0] + (bisector[0] / bisLen) * centerDist,
    corner[1] + (bisector[1] / bisLen) * centerDist,
  ];

  const cross = u1[0] * u2[1] - u1[1] * u2[0];
  const clockwise = cross > 0;

  // Build new topology
  const newVertices = { ...profile.vertices, [vT1.id]: vT1, [vT2.id]: vT2 };
  delete newVertices[cornerVertexId]; // corner vertex removed

  const newEdges = [...profile.edges];
  // Shorten prev edge to end at t1
  newEdges[prevEdgeIdx] = { ...prevEdge, endVertexId: vT1.id } as LineEdge;
  // Shorten next edge to start at t2
  newEdges[nextEdgeIdx] = { ...nextEdge, startVertexId: vT2.id } as LineEdge;
  // Insert fillet arc between prev and next
  const filletEdge: FilletEdge = {
    id: uuid(), type: 'fillet',
    startVertexId: vT1.id, endVertexId: vT2.id,
    center, radius, clockwise,
  };
  newEdges.splice(nextEdgeIdx, 0, filletEdge);

  return { ...profile, vertices: newVertices, edges: newEdges };
}

/**
 * Apply chamfer at a corner vertex.
 * Splits the corner into two new vertices connected by a chamfer line.
 */
export function applyChamfer(profile: Profile2D, cornerVertexId: VertexId, distance: number): Profile2D {
  const { prevEdgeIdx, nextEdgeIdx } = findCornerEdges(profile, cornerVertexId);
  if (prevEdgeIdx < 0 || nextEdgeIdx < 0) return profile;

  const prevEdge = profile.edges[prevEdgeIdx];
  const nextEdge = profile.edges[nextEdgeIdx];
  if (prevEdge.type !== 'line' || nextEdge.type !== 'line') return profile;

  const corner = getVertex(profile, cornerVertexId);
  const prevStart = getVertex(profile, prevEdge.startVertexId);
  const nextEnd = getVertex(profile, nextEdge.endVertexId);

  const d1: [number, number] = [prevStart[0] - corner[0], prevStart[1] - corner[1]];
  const d2: [number, number] = [nextEnd[0] - corner[0], nextEnd[1] - corner[1]];
  const len1 = Math.sqrt(d1[0] ** 2 + d1[1] ** 2);
  const len2 = Math.sqrt(d2[0] ** 2 + d2[1] ** 2);
  if (distance > len1 * 0.9 || distance > len2 * 0.9) return profile;

  const t1Pos: [number, number] = [corner[0] + (d1[0] / len1) * distance, corner[1] + (d1[1] / len1) * distance];
  const t2Pos: [number, number] = [corner[0] + (d2[0] / len2) * distance, corner[1] + (d2[1] / len2) * distance];
  const vT1 = createVertex(t1Pos);
  const vT2 = createVertex(t2Pos);

  const newVertices = { ...profile.vertices, [vT1.id]: vT1, [vT2.id]: vT2 };
  delete newVertices[cornerVertexId];

  const newEdges = [...profile.edges];
  newEdges[prevEdgeIdx] = { ...prevEdge, endVertexId: vT1.id } as LineEdge;
  newEdges[nextEdgeIdx] = { ...nextEdge, startVertexId: vT2.id } as LineEdge;
  const chamferEdge: ChamferEdge = {
    id: uuid(), type: 'chamfer',
    startVertexId: vT1.id, endVertexId: vT2.id,
  };
  newEdges.splice(nextEdgeIdx, 0, chamferEdge);

  return { ...profile, vertices: newVertices, edges: newEdges };
}

// ─── Query helpers ────────────────────────────────────────────────────────────

/** Find edges connected to a vertex (as endpoint). */
export function getConnectedEdges(profile: Profile2D, vertexId: VertexId): Edge2D[] {
  return profile.edges.filter(e => {
    if (e.type === 'circle') return e.centerVertexId === vertexId;
    return e.startVertexId === vertexId || e.endVertexId === vertexId;
  });
}

/** Get all vertex IDs in edge traversal order. */
export function getOrderedVertexIds(profile: Profile2D): VertexId[] {
  return profile.edges
    .filter(e => e.type !== 'circle')
    .map(e => (e as LineEdge).startVertexId);
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function findCornerEdges(profile: Profile2D, cornerVertexId: VertexId): { prevEdgeIdx: number; nextEdgeIdx: number } {
  let prevEdgeIdx = -1, nextEdgeIdx = -1;
  for (let i = 0; i < profile.edges.length; i++) {
    const e = profile.edges[i];
    if (e.type === 'circle') continue;
    if (e.endVertexId === cornerVertexId) prevEdgeIdx = i;
    if (e.startVertexId === cornerVertexId) nextEdgeIdx = i;
  }
  return { prevEdgeIdx, nextEdgeIdx };
}

function edgeRadius(profile: Profile2D, edge: ArcEdge | FilletEdge): number {
  if ('radius' in edge) return edge.radius;
  // Compute from center and start vertex
  const start = getVertex(profile, edge.startVertexId);
  const dx = start[0] - edge.center[0], dy = start[1] - edge.center[1];
  return Math.sqrt(dx * dx + dy * dy);
}

function tessellateArc(
  start: [number, number], end: [number, number],
  center: [number, number], radius: number,
  clockwise: boolean, segments: number
): [number, number][] {
  let startAngle = Math.atan2(start[1] - center[1], start[0] - center[0]);
  let endAngle = Math.atan2(end[1] - center[1], end[0] - center[0]);

  let sweep: number;
  if (clockwise) {
    sweep = startAngle - endAngle;
    if (sweep <= 0) sweep += Math.PI * 2;
    sweep = -sweep;
  } else {
    sweep = endAngle - startAngle;
    if (sweep <= 0) sweep += Math.PI * 2;
  }

  const numSegs = Math.max(2, Math.round(Math.abs(sweep) / (Math.PI * 2) * segments));
  const points: [number, number][] = [];
  for (let i = 1; i <= numSegs; i++) {
    const angle = startAngle + sweep * (i / numSegs);
    points.push([center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius]);
  }
  if (points.length > 0) points[points.length - 1] = end;
  return points;
}

function tessellateCircle(center: [number, number], radius: number, segments: number): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push([center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius]);
  }
  return points;
}

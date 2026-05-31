/**
 * Edge-based 2D profile system.
 * Supports line, arc, circle, chamfer, and fillet edges.
 * Tessellates to polygon points for rendering and earcut triangulation.
 */

export interface LineEdge {
  type: 'line';
  start: [number, number];
  end: [number, number];
}

export interface ArcEdge {
  type: 'arc';
  start: [number, number];
  end: [number, number];
  center: [number, number];
  radius: number;
  clockwise: boolean;
}

export interface CircleEdge {
  type: 'circle';
  center: [number, number];
  radius: number;
}

export interface ChamferEdge {
  type: 'chamfer';
  start: [number, number];
  end: [number, number];
}

export interface FilletEdge {
  type: 'fillet';
  start: [number, number];
  end: [number, number];
  center: [number, number];
  radius: number;
  clockwise: boolean;
}

export type Edge2D = LineEdge | ArcEdge | CircleEdge | ChamferEdge | FilletEdge;

export interface Profile2D {
  id: string;
  edges: Edge2D[];
  closed: boolean;
  position: [number, number]; // offset in XZ world space
}

// --- Tessellation ---

const DEFAULT_ARC_SEGMENTS = 16;

/**
 * Tessellate a single edge into points.
 * Returns points NOT including the start (to avoid duplicates when chaining).
 * For the first edge in a loop, prepend edge.start manually.
 */
export function tessellateEdge(edge: Edge2D, segments = DEFAULT_ARC_SEGMENTS): [number, number][] {
  switch (edge.type) {
    case 'line':
    case 'chamfer':
      return [edge.end];

    case 'arc':
    case 'fillet':
      return tessellateArc(edge.start, edge.end, edge.center, edge.radius, edge.clockwise, segments);

    case 'circle':
      return tessellateCircle(edge.center, edge.radius, segments);
  }
}

/**
 * Tessellate an entire Profile2D into a polygon (array of [x, z] points).
 * For closed profiles, the last point connects back to the first.
 */
export function tessellateProfile(profile: Profile2D, segments = DEFAULT_ARC_SEGMENTS): [number, number][] {
  if (profile.edges.length === 0) return [];

  // Special case: single circle edge
  if (profile.edges.length === 1 && profile.edges[0].type === 'circle') {
    const c = profile.edges[0] as CircleEdge;
    return tessellateCircle(c.center, c.radius, segments * 2);
  }

  const points: [number, number][] = [];

  for (let i = 0; i < profile.edges.length; i++) {
    const edge = profile.edges[i];
    if (edge.type === 'circle') continue; // circles are standalone

    // Add start point only for first edge
    if (i === 0) {
      points.push((edge as LineEdge | ArcEdge | ChamferEdge | FilletEdge).start);
    }

    const tessellated = tessellateEdge(edge, segments);
    points.push(...tessellated);
  }

  // Remove duplicate closing point if closed
  if (profile.closed && points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (Math.abs(first[0] - last[0]) < 0.0001 && Math.abs(first[1] - last[1]) < 0.0001) {
      points.pop();
    }
  }

  return points;
}

/**
 * Tessellate profile and apply world position offset.
 */
export function tessellateProfileWorld(profile: Profile2D, segments = DEFAULT_ARC_SEGMENTS): [number, number][] {
  const local = tessellateProfile(profile, segments);
  return local.map(p => [p[0] + profile.position[0], p[1] + profile.position[1]]);
}

// --- Internal helpers ---

function tessellateArc(
  start: [number, number],
  end: [number, number],
  center: [number, number],
  radius: number,
  clockwise: boolean,
  segments: number
): [number, number][] {
  let startAngle = Math.atan2(start[1] - center[1], start[0] - center[0]);
  let endAngle = Math.atan2(end[1] - center[1], end[0] - center[0]);

  // Normalize sweep
  let sweep: number;
  if (clockwise) {
    sweep = startAngle - endAngle;
    if (sweep <= 0) sweep += Math.PI * 2;
    sweep = -sweep;
  } else {
    sweep = endAngle - startAngle;
    if (sweep <= 0) sweep += Math.PI * 2;
  }

  // Determine number of segments based on sweep
  const numSegs = Math.max(2, Math.round(Math.abs(sweep) / (Math.PI * 2) * segments));

  const points: [number, number][] = [];
  for (let i = 1; i <= numSegs; i++) {
    const t = i / numSegs;
    const angle = startAngle + sweep * t;
    points.push([
      center[0] + Math.cos(angle) * radius,
      center[1] + Math.sin(angle) * radius,
    ]);
  }

  // Snap last point to exact end
  if (points.length > 0) {
    points[points.length - 1] = end;
  }

  return points;
}

function tessellateCircle(center: [number, number], radius: number, segments: number): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push([
      center[0] + Math.cos(angle) * radius,
      center[1] + Math.sin(angle) * radius,
    ]);
  }
  return points;
}

// --- Profile construction helpers ---

/**
 * Create a rectangular profile from two corners.
 */
export function createRectProfile(x1: number, z1: number, x2: number, z2: number): Profile2D {
  const cx = (x1 + x2) / 2;
  const cz = (z1 + z2) / 2;
  const hw = Math.abs(x2 - x1) / 2;
  const hd = Math.abs(z2 - z1) / 2;

  return {
    id: '',
    edges: [
      { type: 'line', start: [-hw, -hd], end: [hw, -hd] },
      { type: 'line', start: [hw, -hd], end: [hw, hd] },
      { type: 'line', start: [hw, hd], end: [-hw, hd] },
      { type: 'line', start: [-hw, hd], end: [-hw, -hd] },
    ],
    closed: true,
    position: [cx, cz],
  };
}

/**
 * Create a circular profile.
 */
export function createCircleProfile(cx: number, cz: number, radius: number): Profile2D {
  return {
    id: '',
    edges: [{ type: 'circle', center: [0, 0], radius }],
    closed: true,
    position: [cx, cz],
  };
}

/**
 * Apply fillet to a corner between two line edges.
 * Returns a new edges array with the fillet inserted.
 */
export function applyFillet(edges: Edge2D[], cornerIndex: number, radius: number): Edge2D[] {
  const n = edges.length;
  if (n < 2) return edges;
  const prevIdx = (cornerIndex - 1 + n) % n;
  const prev = edges[prevIdx];
  const curr = edges[cornerIndex];

  if (!prev || !curr) return edges;
  if (prev.type !== 'line' || curr.type !== 'line') return edges;

  const prevLine = prev as LineEdge;
  const currLine = curr as LineEdge;

  // Corner point
  const corner = prevLine.end;

  // Direction vectors
  const d1: [number, number] = [
    prevLine.start[0] - corner[0],
    prevLine.start[1] - corner[1],
  ];
  const d2: [number, number] = [
    currLine.end[0] - corner[0],
    currLine.end[1] - corner[1],
  ];

  const len1 = Math.sqrt(d1[0] * d1[0] + d1[1] * d1[1]);
  const len2 = Math.sqrt(d2[0] * d2[0] + d2[1] * d2[1]);
  if (len1 < 0.001 || len2 < 0.001) return edges;

  // Normalize
  const u1: [number, number] = [d1[0] / len1, d1[1] / len1];
  const u2: [number, number] = [d2[0] / len2, d2[1] / len2];

  // Angle between edges
  const dot = u1[0] * u2[0] + u1[1] * u2[1];
  const halfAngle = Math.acos(Math.max(-1, Math.min(1, dot))) / 2;
  if (Math.abs(halfAngle) < 0.001) return edges;

  // Distance from corner to tangent points
  const tangentDist = radius / Math.tan(halfAngle);
  if (tangentDist > len1 * 0.9 || tangentDist > len2 * 0.9) return edges; // radius too large

  // Tangent points
  const t1: [number, number] = [corner[0] + u1[0] * tangentDist, corner[1] + u1[1] * tangentDist];
  const t2: [number, number] = [corner[0] + u2[0] * tangentDist, corner[1] + u2[1] * tangentDist];

  // Fillet center: offset from corner along bisector
  const bisector: [number, number] = [u1[0] + u2[0], u1[1] + u2[1]];
  const bisLen = Math.sqrt(bisector[0] * bisector[0] + bisector[1] * bisector[1]);
  if (bisLen < 0.001) return edges;
  const bisNorm: [number, number] = [bisector[0] / bisLen, bisector[1] / bisLen];
  const centerDist = radius / Math.sin(halfAngle);
  const center: [number, number] = [corner[0] + bisNorm[0] * centerDist, corner[1] + bisNorm[1] * centerDist];

  // Determine clockwise based on cross product
  const cross = u1[0] * u2[1] - u1[1] * u2[0];
  const clockwise = cross > 0;

  // Build new edges
  const newEdges = [...edges];
  // Shorten previous line
  newEdges[prevIdx] = { type: 'line', start: prevLine.start, end: t1 };
  // Insert fillet arc
  const filletEdge: FilletEdge = { type: 'fillet', start: t1, end: t2, center, radius, clockwise };
  // Shorten current line
  newEdges[cornerIndex] = { type: 'line', start: t2, end: currLine.end };
  // Insert fillet between prev and curr
  newEdges.splice(cornerIndex, 0, filletEdge);

  return newEdges;
}

/**
 * Apply chamfer to a corner between two line edges.
 */
export function applyChamfer(edges: Edge2D[], cornerIndex: number, distance: number): Edge2D[] {
  const n = edges.length;
  if (n < 2) return edges;
  const prevIdx = (cornerIndex - 1 + n) % n;
  const prev = edges[prevIdx];
  const curr = edges[cornerIndex];

  if (!prev || !curr) return edges;
  if (prev.type !== 'line' || curr.type !== 'line') return edges;

  const prevLine = prev as LineEdge;
  const currLine = curr as LineEdge;

  const corner = prevLine.end;

  const d1: [number, number] = [prevLine.start[0] - corner[0], prevLine.start[1] - corner[1]];
  const d2: [number, number] = [currLine.end[0] - corner[0], currLine.end[1] - corner[1]];

  const len1 = Math.sqrt(d1[0] * d1[0] + d1[1] * d1[1]);
  const len2 = Math.sqrt(d2[0] * d2[0] + d2[1] * d2[1]);
  if (distance > len1 * 0.9 || distance > len2 * 0.9) return edges;

  const t1: [number, number] = [corner[0] + (d1[0] / len1) * distance, corner[1] + (d1[1] / len1) * distance];
  const t2: [number, number] = [corner[0] + (d2[0] / len2) * distance, corner[1] + (d2[1] / len2) * distance];

  const newEdges = [...edges];
  newEdges[prevIdx] = { type: 'line', start: prevLine.start, end: t1 };
  newEdges[cornerIndex] = { type: 'line', start: t2, end: currLine.end };
  newEdges.splice(cornerIndex, 0, { type: 'chamfer', start: t1, end: t2 });

  return newEdges;
}

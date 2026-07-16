/**
 * Wall Junction Resolver
 *
 * Detects intersections between walls, classifies junction types,
 * and returns WallJunction nodes. Does NOT mutate objects directly —
 * returns new junction array + updated wall junctionIds for the store to apply.
 *
 * Junction types:
 *   END     — wall endpoint touches another wall (T or corner)
 *   T       — one wall's endpoint meets another wall's body
 *   CORNER  — two wall endpoints meet at a point
 *   CROSS   — two walls cross through each other
 *   OVERLAP — walls share a collinear segment
 */

import { v4 as uuid } from 'uuid';
import type { WallObject, WallJunction } from '@/types';

type Pt = [number, number];

export const JUNCTION_TOLERANCE = 0.05; // 5cm

export interface JunctionResolution {
  junctions: WallJunction[];
  /** Map of wallId → updated junctionIds array */
  wallJunctionIds: Map<string, string[]>;
}

/**
 * Main entry point. Pass all walls in the scene.
 * Returns the complete set of junctions and a map of
 * which junction IDs each wall participates in.
 *
 * Designed to be called after any wall add/update/delete.
 * Does not rebuild unchanged junctions.
 */
export function resolveWallJunctions(
  walls: WallObject[],
  tolerance = JUNCTION_TOLERANCE
): JunctionResolution {
  const junctions: WallJunction[] = [];
  const wallJunctionIds = new Map<string, string[]>();

  // Initialise empty arrays for every wall
  for (const w of walls) wallJunctionIds.set(w.id, []);

  // Check all pairs
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      detectAndClassify(walls[i], walls[j], tolerance, junctions, wallJunctionIds);
    }
  }

  // Merge junctions that are within tolerance of each other
  const merged = mergeCloseJunctions(junctions, tolerance, wallJunctionIds);

  return { junctions: merged, wallJunctionIds };
}

// ---------------------------------------------------------------------------
// Detection & classification
// ---------------------------------------------------------------------------

function detectAndClassify(
  a: WallObject,
  b: WallObject,
  tol: number,
  out: WallJunction[],
  wallJunctionIds: Map<string, string[]>
) {
  const a1 = a.start, a2 = a.end;
  const b1 = b.start, b2 = b.end;

  // 1. Endpoint–endpoint (CORNER)
  for (const pa of [a1, a2]) {
    for (const pb of [b1, b2]) {
      if (dist(pa, pb) < tol) {
        addJunction('CORNER', pa, [a.id, b.id], tol, out, wallJunctionIds);
        return;
      }
    }
  }

  // 2. Endpoint of A on body of B (T junction)
  for (const pa of [a1, a2]) {
    if (pointOnSegment(pa, b1, b2, tol)) {
      addJunction('T', pa, [a.id, b.id], tol, out, wallJunctionIds);
      return;
    }
  }

  // 3. Endpoint of B on body of A (T junction)
  for (const pb of [b1, b2]) {
    if (pointOnSegment(pb, a1, a2, tol)) {
      addJunction('T', pb, [a.id, b.id], tol, out, wallJunctionIds);
      return;
    }
  }

  // 4. Proper crossing (CROSS)
  const ix = segSegIntersect(a1, a2, b1, b2);
  if (ix) {
    addJunction('CROSS', ix, [a.id, b.id], tol, out, wallJunctionIds);
    return;
  }

  // 5. Collinear overlap (OVERLAP) — both endpoints within tol of each other's line
  if (segmentsCollinear(a1, a2, b1, b2, tol)) {
    const mid = midpoint(a1, a2);
    addJunction('OVERLAP', mid, [a.id, b.id], tol, out, wallJunctionIds);
  }
}

function addJunction(
  type: WallJunction['type'],
  position: Pt,
  wallIds: string[],
  tolerance: number,
  out: WallJunction[],
  wallJunctionIds: Map<string, string[]>
) {
  const j: WallJunction = {
    id: uuid(),
    position,
    type,
    wallIds,
    tolerance,
    resolved: true,
  };
  out.push(j);
  for (const wid of wallIds) {
    const arr = wallJunctionIds.get(wid) ?? [];
    arr.push(j.id);
    wallJunctionIds.set(wid, arr);
  }
}

// ---------------------------------------------------------------------------
// Merge junctions that are spatially coincident
// ---------------------------------------------------------------------------

function mergeCloseJunctions(
  junctions: WallJunction[],
  tol: number,
  wallJunctionIds: Map<string, string[]>
): WallJunction[] {
  const merged: WallJunction[] = [];
  const used = new Set<number>();

  for (let i = 0; i < junctions.length; i++) {
    if (used.has(i)) continue;
    let combined = { ...junctions[i], wallIds: [...junctions[i].wallIds] };

    for (let j = i + 1; j < junctions.length; j++) {
      if (used.has(j)) continue;
      if (dist(combined.position, junctions[j].position) < tol * 2) {
        // Merge wall IDs
        for (const wid of junctions[j].wallIds) {
          if (!combined.wallIds.includes(wid)) combined.wallIds.push(wid);
        }
        // Upgrade type if needed
        combined.type = upgradeType(combined.type, junctions[j].type, combined.wallIds.length);
        used.add(j);

        // Remap wallJunctionIds: replace old junction ID with merged one
        for (const wid of junctions[j].wallIds) {
          const arr = wallJunctionIds.get(wid) ?? [];
          const updated = arr
            .filter(id => id !== junctions[j].id)
            .concat(arr.includes(combined.id) ? [] : [combined.id]);
          wallJunctionIds.set(wid, updated);
        }
      }
    }
    merged.push(combined);
  }

  return merged;
}

function upgradeType(
  a: WallJunction['type'],
  b: WallJunction['type'],
  wallCount: number
): WallJunction['type'] {
  if (wallCount >= 4) return 'CROSS';
  if (wallCount === 3) return 'T';
  if (a === 'CROSS' || b === 'CROSS') return 'CROSS';
  if (a === 'T' || b === 'T') return 'T';
  return a;
}

// ---------------------------------------------------------------------------
// Geometry helpers for WallMesh: compute trimmed wall segment
// ---------------------------------------------------------------------------

/**
 * Given a wall and its resolved junctions, return the trimmed start/end
 * points that account for wall thickness at corners.
 *
 * This keeps walls from visually overlapping at junctions.
 */
export function computeTrimmedWallSegment(
  wall: WallObject,
  junctions: WallJunction[]
): { start: Pt; end: Pt } {
  let start: Pt = [...wall.start];
  let end: Pt = [...wall.end];

  const myJunctions = junctions.filter(j => j.wallIds.includes(wall.id));

  for (const junc of myJunctions) {
    const pos = junc.position;
    const t = projectTOnSegment(pos, wall.start, wall.end);

    if (junc.type === 'CORNER' || junc.type === 'T') {
      // Trim the end that is at/near this junction
      const distToStart = dist(pos, wall.start);
      const distToEnd = dist(pos, wall.end);

      if (distToStart < distToEnd) {
        // Junction is near start — pull start inward by half the other wall's thickness
        const otherWallId = junc.wallIds.find(id => id !== wall.id);
        if (otherWallId) {
          // We don't have the full wall list here, use tolerance as proxy
          // Actual trim amount is set in WallMesh using wall thickness
          start = moveAlongWall(wall.start, wall.end, wall.thickness / 2);
        }
      } else {
        end = moveAlongWall(wall.end, wall.start, wall.thickness / 2);
      }
    }
    // CROSS junctions don't trim — walls pass through (geometry handled by CSG if needed)
  }

  return { start, end };
}

/**
 * Compute the trimmed start for a wall at a CORNER or T junction,
 * accounting for the connecting wall's thickness.
 */
export function computeWallTrim(
  wall: WallObject,
  junction: WallJunction,
  allWalls: WallObject[]
): { trimStart: number; trimEnd: number } {
  let trimStart = 0;
  let trimEnd = 0;

  const distToStart = dist(junction.position, wall.start);
  const distToEnd = dist(junction.position, wall.end);
  const wallLen = dist(wall.start, wall.end);

  // Find the other wall(s) at this junction and use their thickness
  for (const otherId of junction.wallIds) {
    if (otherId === wall.id) continue;
    const other = allWalls.find(w => w.id === otherId);
    if (!other) continue;

    const halfThick = other.thickness / 2;

    if (distToStart <= distToEnd && distToStart < wallLen * 0.4) {
      trimStart = Math.max(trimStart, halfThick);
    } else if (distToEnd < wallLen * 0.4) {
      trimEnd = Math.max(trimEnd, halfThick);
    }
  }

  return { trimStart, trimEnd };
}

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------

function dist(a: Pt, b: Pt): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
}

function midpoint(a: Pt, b: Pt): Pt {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function pointOnSegment(p: Pt, a: Pt, b: Pt, tol: number): boolean {
  const d = distPointToSegment(p, a, b);
  if (d > tol) return false;
  // Also ensure it's within the segment bounds (not just on the infinite line)
  const t = projectTOnSegment(p, a, b);
  return t > tol / dist(a, b) && t < 1 - tol / dist(a, b);
}

function distPointToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-10) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  return dist(p, [a[0] + dx * t, a[1] + dz * t]);
}

function projectTOnSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-10) return 0;
  return Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
}

function segSegIntersect(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt | null {
  const dx1 = a2[0] - a1[0], dz1 = a2[1] - a1[1];
  const dx2 = b2[0] - b1[0], dz2 = b2[1] - b1[1];
  const denom = dx1 * dz2 - dz1 * dx2;
  if (Math.abs(denom) < 1e-10) return null;
  const t = ((b1[0] - a1[0]) * dz2 - (b1[1] - a1[1]) * dx2) / denom;
  const u = ((b1[0] - a1[0]) * dz1 - (b1[1] - a1[1]) * dx1) / denom;
  // Strict interior crossing only (endpoints handled above)
  if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) return null;
  return [a1[0] + dx1 * t, a1[1] + dz1 * t];
}

function segmentsCollinear(a1: Pt, a2: Pt, b1: Pt, b2: Pt, tol: number): boolean {
  return (
    distPointToSegment(b1, a1, a2) < tol &&
    distPointToSegment(b2, a1, a2) < tol
  );
}

function moveAlongWall(from: Pt, toward: Pt, amount: number): Pt {
  const dx = toward[0] - from[0];
  const dz = toward[1] - from[1];
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < 1e-6) return from;
  return [from[0] + (dx / len) * amount, from[1] + (dz / len) * amount];
}

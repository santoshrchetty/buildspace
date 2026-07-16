/**
 * collectPlanarEdges — gathers all scene geometry as UV-projected edges
 * on a given SketchPlane. Uses resolveWorldVertices() as the single
 * authoritative vertex source.
 */

import type { ObjectType, WallObject, ProfileObject, SketchPlane } from '@/types';
import { resolveWorldVertices, worldToUV, getProfilePlane } from '../sketchPlane';

export type Pt = [number, number];

export interface PlanarEdge {
  aUV: Pt;
  bUV: Pt;
  worldA: [number, number, number];
  worldB: [number, number, number];
  sourceId: string;
  sourceType: 'wall' | 'profile';
}

/** Maximum distance from the sketch plane for an object to be included. */
const PLANE_TOLERANCE = 1.5;

/**
 * Collect all edges from scene objects, projected onto the given sketch plane.
 * Only includes geometry that lies on (or very near) the plane.
 */
export function collectPlanarEdges(objects: ObjectType[], plane: SketchPlane): PlanarEdge[] {
  const edges: PlanarEdge[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;

    if (obj.type === 'wall') {
      collectWallEdges(obj as WallObject, plane, edges);
    } else if (obj.type === 'profile') {
      collectProfileEdges(obj as ProfileObject, plane, edges);
    }
  }

  return edges;
}

function distToPlane(world: [number, number, number], plane: SketchPlane): number {
  const dx = world[0] - plane.origin[0];
  const dy = world[1] - plane.origin[1];
  const dz = world[2] - plane.origin[2];
  return Math.abs(dx * plane.normal[0] + dy * plane.normal[1] + dz * plane.normal[2]);
}

function collectWallEdges(w: WallObject, plane: SketchPlane, out: PlanarEdge[]) {
  // Walls store start/end as [x, z] at y=0
  const worldA: [number, number, number] = [w.start[0], 0, w.start[1]];
  const worldB: [number, number, number] = [w.end[0], 0, w.end[1]];

  if (distToPlane(worldA, plane) > PLANE_TOLERANCE) return;
  if (distToPlane(worldB, plane) > PLANE_TOLERANCE) return;

  out.push({
    aUV: worldToUV(worldA, plane),
    bUV: worldToUV(worldB, plane),
    worldA,
    worldB,
    sourceId: w.id,
    sourceType: 'wall',
  });
}

function collectProfileEdges(p: ProfileObject, plane: SketchPlane, out: PlanarEdge[]) {
  // Circle with plane metadata
  if (p.shape === 'circle' && p.radius) {
    const profPlane = getProfilePlane(p);
    const center: [number, number, number] = profPlane.origin as [number, number, number];
    if (distToPlane(center, plane) > PLANE_TOLERANCE) return;

    const segs = p.segments || 32;
    for (let i = 0; i < segs; i++) {
      const a1 = (i / segs) * Math.PI * 2;
      const a2 = ((i + 1) / segs) * Math.PI * 2;
      const wA = circlePoint(center, profPlane, p.radius, a1);
      const wB = circlePoint(center, profPlane, p.radius, a2);
      out.push({
        aUV: worldToUV(wA, plane),
        bUV: worldToUV(wB, plane),
        worldA: wA,
        worldB: wB,
        sourceId: p.id,
        sourceType: 'profile',
      });
    }
    return;
  }

  // Polygon / polyline
  const verts = resolveWorldVertices(p);
  if (!verts || verts.length < 2) return;

  // Check if geometry lies on the target plane
  if (distToPlane(verts[0], plane) > PLANE_TOLERANCE) return;

  const count = p.closed ? verts.length : verts.length - 1;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % verts.length;
    out.push({
      aUV: worldToUV(verts[i], plane),
      bUV: worldToUV(verts[j], plane),
      worldA: verts[i],
      worldB: verts[j],
      sourceId: p.id,
      sourceType: 'profile',
    });
  }
}

function circlePoint(
  center: [number, number, number],
  profPlane: SketchPlane,
  radius: number,
  angle: number
): [number, number, number] {
  const u = Math.cos(angle) * radius;
  const v = Math.sin(angle) * radius;
  return [
    center[0] + u * profPlane.xAxis[0] + v * profPlane.yAxis[0],
    center[1] + u * profPlane.xAxis[1] + v * profPlane.yAxis[1],
    center[2] + u * profPlane.xAxis[2] + v * profPlane.yAxis[2],
  ];
}

/**
 * 2D Boolean operations for flat profiles on the XZ plane.
 * Uses polygon-clipping library for union/difference/intersection.
 */
import polygonClipping from 'polygon-clipping';
import type { ProfileObject } from '@/types';
import * as THREE from 'three';

type Pair = [number, number];
type Ring = Pair[];
type Polygon = Ring[];
type MultiPolygon = Polygon[];

/**
 * Extract 2D polygon (outer + holes) from a profile object.
 * Returns coordinates in world XZ space.
 */
export function profileToPolygon(obj: ProfileObject): MultiPolygon | null {
  const points = getProfilePoints(obj);
  if (!points || points.length < 3) return null;

  // Transform points to world XZ (apply position offset)
  const ring: Ring = points.map(p => [
    p[0] + obj.position[0],
    p[1] + obj.position[2],
  ]);

  // Ensure closed (polygon-clipping expects closed rings implicitly)
  return [[ring]];
}

/**
 * Get the 2D points of a profile in local space.
 */
function getProfilePoints(obj: ProfileObject): [number, number][] | null {
  switch (obj.shape) {
    case 'polygon':
    case 'rectangle':
      return obj.points && obj.points.length >= 3 ? obj.points : null;

    case 'circle': {
      if (!obj.radius) return null;
      const segs = obj.segments || 32;
      const pts: [number, number][] = [];
      for (let i = 0; i < segs; i++) {
        const angle = (i / segs) * Math.PI * 2;
        pts.push([Math.cos(angle) * obj.radius, Math.sin(angle) * obj.radius]);
      }
      return pts;
    }

    case 'arc': {
      if (!obj.radius) return null;
      const segs = obj.segments || 32;
      const sweep = obj.arcAngle || Math.PI;
      const pts: [number, number][] = [[0, 0]];
      for (let i = 0; i <= segs; i++) {
        const angle = (i / segs) * sweep;
        pts.push([Math.cos(angle) * obj.radius, Math.sin(angle) * obj.radius]);
      }
      return pts;
    }

    default:
      return null;
  }
}

export interface Boolean2DResult {
  outerLoop: [number, number][];
  holes: [number, number][][];
}

/**
 * Perform 2D difference: subject - clip
 * Returns array of result polygons (each with outer + holes)
 */
export function boolean2DDifference(
  subject: MultiPolygon,
  clip: MultiPolygon
): Boolean2DResult[] {
  const result = polygonClipping.difference(subject, clip);
  return multiPolygonToResults(result);
}

/**
 * Perform 2D union: subject + clip
 */
export function boolean2DUnion(
  subject: MultiPolygon,
  clip: MultiPolygon
): Boolean2DResult[] {
  const result = polygonClipping.union(subject, clip);
  return multiPolygonToResults(result);
}

/**
 * Perform 2D intersection: subject ∩ clip
 */
export function boolean2DIntersection(
  subject: MultiPolygon,
  clip: MultiPolygon
): Boolean2DResult[] {
  const result = polygonClipping.intersection(subject, clip);
  return multiPolygonToResults(result);
}

function multiPolygonToResults(mp: MultiPolygon): Boolean2DResult[] {
  return mp.map(polygon => {
    const outerLoop = polygon[0] as [number, number][];
    const holes = polygon.slice(1) as [number, number][][];
    return { outerLoop, holes };
  });
}

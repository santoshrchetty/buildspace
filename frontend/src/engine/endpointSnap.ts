/**
 * Endpoint snapping — finds the nearest endpoint from all 2D geometry in the scene.
 */

import type { ObjectType, WallObject, ProfileObject } from '@/types';

type Pt = [number, number];

const ENDPOINT_SNAP_RADIUS = 0.4;

/**
 * Returns the nearest endpoint within snap radius, or null if none found.
 */
export function snapToEndpoint(point: Pt, objects: ObjectType[], excludeIds?: string[]): Pt | null {
  const endpoints = collectEndpoints(objects, excludeIds);
  let best: Pt | null = null;
  let bestDist = ENDPOINT_SNAP_RADIUS;

  for (const ep of endpoints) {
    const d = Math.sqrt((point[0] - ep[0]) ** 2 + (point[1] - ep[1]) ** 2);
    if (d < bestDist) {
      bestDist = d;
      best = ep;
    }
  }

  return best;
}

function collectEndpoints(objects: ObjectType[], excludeIds?: string[]): Pt[] {
  const pts: Pt[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;
    if (excludeIds && excludeIds.includes(obj.id)) continue;

    if (obj.type === 'wall') {
      const w = obj as WallObject;
      pts.push(w.start, w.end);
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      if (p.shape === 'circle' && p.radius) {
        // Circle center as a snap point
        pts.push([p.position[0], p.position[2]]);
      } else if (p.points && p.points.length >= 1) {
        for (const pt of p.points) {
          pts.push([pt[0] + p.position[0], pt[1] + p.position[2]]);
        }
      }
    }
  }

  return pts;
}

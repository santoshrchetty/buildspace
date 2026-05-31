/**
 * Conversion between Profile2D (edge-based) and ProfileObject (point-based).
 */
import { v4 as uuid } from 'uuid';
import type { ProfileObject } from '@/types';
import type { Profile2D, Edge2D, LineEdge } from './profile2d';
import { tessellateProfile } from './profile2d';

/**
 * Convert a Profile2D to ProfileObject points for rendering.
 * Tessellates curves into line segments.
 */
export function profile2DToProfileObject(
  profile: Profile2D,
  segments = 16
): Partial<ProfileObject> {
  const points = tessellateProfile(profile, segments);
  return {
    shape: 'polygon',
    points,
    closed: profile.closed,
    position: [profile.position[0], 0, profile.position[1]],
  };
}

/**
 * Convert existing ProfileObject points to a Profile2D (all line edges).
 */
export function profileObjectToProfile2D(obj: ProfileObject): Profile2D {
  const points = obj.points || [];
  const edges: Edge2D[] = [];

  for (let i = 0; i < points.length; i++) {
    const j = obj.closed ? (i + 1) % points.length : i + 1;
    if (j >= points.length) break;
    edges.push({
      type: 'line',
      start: points[i],
      end: points[j],
    } as LineEdge);
  }

  return {
    id: obj.id,
    edges,
    closed: obj.closed || false,
    position: [obj.position[0], obj.position[2]],
  };
}

/**
 * Create a ProfileObject from a Profile2D, ready to add to the scene.
 */
export function createProfileObjectFromProfile2D(
  profile: Profile2D,
  name = 'Profile',
  segments = 16
): ProfileObject {
  const points = tessellateProfile(profile, segments);
  return {
    id: uuid(),
    type: 'profile',
    shape: 'polygon',
    name,
    position: [profile.position[0], 0, profile.position[1]],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    points,
    closed: profile.closed,
    extrudeHeight: 0,
    visible: true,
    locked: false,
  };
}

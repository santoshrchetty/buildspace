/**
 * Conversion between Profile2D (topology-based) and ProfileObject (point-based).
 *
 * This layer is intentionally thin — it doesn't know how profiles are built
 * internally. It only translates between representations.
 */
import { v4 as uuid } from 'uuid';
import type { ProfileObject } from '@/types';
import type { Profile2D, Vertex2D, Edge2D } from './profile2d';
import { tessellateProfile } from './profile2d';

// ─── Profile2D → ProfileObject ────────────────────────────────────────────────

/**
 * Convert a Profile2D to ProfileObject fields for rendering.
 * Tessellates curves into line segments.
 */
export function profile2DToProfileObject(
  profile: Profile2D,
  segments = 16
): Partial<ProfileObject> {
  const points = tessellateProfile(profile, segments);
  return {
    shape: inferShape(profile),
    points,
    closed: profile.closed,
    position: [profile.position[0], 0, profile.position[1]],
  };
}

/**
 * Create a full ProfileObject from a Profile2D, ready to add to the scene.
 * Preserves the profile ID if present.
 */
export function createProfileObjectFromProfile2D(
  profile: Profile2D,
  name = 'Profile',
  segments = 16
): ProfileObject {
  const points = tessellateProfile(profile, segments);
  return {
    id: profile.id || uuid(),
    type: 'profile',
    shape: inferShape(profile),
    name,
    position: [profile.position[0], 0, profile.position[1]],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    points,
    closed: profile.closed,
    extrudeHeight: 0,
    visible: true,
    locked: false,
    profile2d: profile,
  };
}

// ─── ProfileObject → Profile2D ────────────────────────────────────────────────

/**
 * Convert existing ProfileObject points to a Profile2D (all line edges).
 * Builds topology graph from the flat point array.
 */
export function profileObjectToProfile2D(obj: ProfileObject): Profile2D {
  const points = obj.points || [];
  if (points.length < 2) {
    return {
      id: obj.id,
      vertices: {},
      edges: [],
      closed: obj.closed || false,
      position: [obj.position[0], obj.position[2]],
    };
  }

  // Build vertex graph from points
  const verts: Vertex2D[] = points.map(p => ({ id: uuid(), position: p as [number, number] }));
  const vertices: { [id: string]: Vertex2D } = {};
  for (const v of verts) vertices[v.id] = v;

  const edgeCount = obj.closed ? verts.length : verts.length - 1;
  const edges: Edge2D[] = [];
  for (let i = 0; i < edgeCount; i++) {
    edges.push({
      id: uuid(),
      type: 'line',
      startVertexId: verts[i].id,
      endVertexId: verts[(i + 1) % verts.length].id,
    });
  }

  return {
    id: obj.id,
    vertices,
    edges,
    closed: obj.closed || false,
    position: [obj.position[0], obj.position[2]],
  };
}

// ─── Validation ───────────────────────────────────────────────────────────────

export interface ValidationError {
  type: 'orphan-vertex' | 'missing-vertex' | 'duplicate-vertex' | 'self-loop' | 'empty';
  message: string;
  entityId?: string;
}

/** Validate profile topology integrity. Returns empty array if valid. */
export function validateProfile(profile: Profile2D): ValidationError[] {
  const errors: ValidationError[] = [];

  if (profile.edges.length === 0 && Object.keys(profile.vertices).length === 0) {
    return []; // empty profile is valid
  }

  // Collect all referenced vertex IDs
  const referenced = new Set<string>();
  for (const edge of profile.edges) {
    if (edge.type === 'circle') {
      referenced.add(edge.centerVertexId);
      if (!profile.vertices[edge.centerVertexId]) {
        errors.push({ type: 'missing-vertex', message: `Edge ${edge.id} references missing vertex ${edge.centerVertexId}`, entityId: edge.id });
      }
    } else {
      referenced.add(edge.startVertexId);
      referenced.add(edge.endVertexId);
      if (!profile.vertices[edge.startVertexId]) {
        errors.push({ type: 'missing-vertex', message: `Edge ${edge.id} references missing start vertex ${edge.startVertexId}`, entityId: edge.id });
      }
      if (!profile.vertices[edge.endVertexId]) {
        errors.push({ type: 'missing-vertex', message: `Edge ${edge.id} references missing end vertex ${edge.endVertexId}`, entityId: edge.id });
      }
      if (edge.startVertexId === edge.endVertexId) {
        errors.push({ type: 'self-loop', message: `Edge ${edge.id} is a self-loop`, entityId: edge.id });
      }
    }
  }

  // Orphan vertices (not referenced by any edge)
  for (const id of Object.keys(profile.vertices)) {
    if (!referenced.has(id)) {
      errors.push({ type: 'orphan-vertex', message: `Vertex ${id} is not referenced by any edge`, entityId: id });
    }
  }

  return errors;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function inferShape(profile: Profile2D): 'polygon' | 'circle' | 'arc' | 'rectangle' {
  if (profile.edges.length === 1 && profile.edges[0].type === 'circle') return 'circle';
  if (profile.edges.length === 1 && profile.edges[0].type === 'arc') return 'arc';
  if (profile.edges.length === 4 && profile.edges.every(e => e.type === 'line') && profile.closed) return 'rectangle';
  return 'polygon';
}

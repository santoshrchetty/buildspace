/**
 * Snap type definitions — shared contract between snap engine, tools, and renderer.
 * The snap engine produces SnapResult; tools consume it; renderer visualizes it.
 */
import type { SketchPlane } from '@/types';
import type { ObjectType } from '@/types';

// ─── Snap types (ordered by priority, highest first) ─────────────────────────

export enum SnapType {
  Endpoint = 'endpoint',
  Intersection = 'intersection',
  Midpoint = 'midpoint',
  Center = 'center',
  Nearest = 'nearest',
  Grid = 'grid',
  None = 'none',
}

/** Priority order — lower index = higher priority. */
export const SNAP_PRIORITY: SnapType[] = [
  SnapType.Endpoint,
  SnapType.Intersection,
  SnapType.Midpoint,
  SnapType.Center,
  SnapType.Nearest,
  SnapType.Grid,
];

// ─── Request / Result ─────────────────────────────────────────────────────────

export interface SnapRequest {
  /** Cursor position in world space (on or near the sketch plane). */
  cursorWorld: [number, number, number];
  /** Active sketch plane for UV projection. */
  plane: SketchPlane;
  /** Scene objects to snap against. */
  objects: ObjectType[];
  /** Snap search radius in world units. */
  radius: number;
  /** Object IDs to exclude from snapping (e.g. the object being drawn). */
  excludeIds?: string[];
  /** Which snap types are enabled. If omitted, all are enabled. */
  enabledTypes?: SnapType[];
}

export interface SnapResult {
  /** Snapped position in world space. */
  world: [number, number, number];
  /** Snapped position projected to sketch plane UV. */
  uv: [number, number];
  /** What kind of snap was found. */
  type: SnapType;
  /** Distance from cursor to snap point (in UV space). */
  distance: number;
  /** Source object ID (if snapped to geometry). */
  objectId?: string;
  /** Edge index within the source object. */
  edgeIndex?: number;
  /** Human-readable label for display. */
  label: string;
}

// ─── Snap candidate (internal, used by individual snap providers) ─────────────

export interface SnapCandidate {
  /** Original world coordinate if known. When set, snapSolver uses it directly. */
  world?: [number, number, number];
  uv: [number, number];
  type: SnapType;
  distance: number;
  objectId?: string;
  edgeIndex?: number;
}

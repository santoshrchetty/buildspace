export interface BaseObject {
  id: string;
  name: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  materialId?: string;
  visible: boolean;
  locked: boolean;
}

export interface WallObject extends BaseObject {
  type: 'wall';
  start: [number, number];
  end: [number, number];
  height: number;
  thickness: number;
  junctionIds?: string[]; // IDs of WallJunction nodes along this wall
}

export interface FloorObject extends BaseObject {
  type: 'floor';
  points: [number, number][];
}

export interface FurnitureObject extends BaseObject {
  type: 'furniture';
  modelUrl?: string;
  category: string;
}

export interface PrimitiveObject extends BaseObject {
  type: 'box' | 'cylinder' | 'sphere' | 'plane';
  dimensions: Record<string, number>;
}

/**
 * Sketch plane metadata — defines the coordinate frame a profile was drawn on.
 * All profile geometry is stored in world coordinates; this records the plane
 * so extrusion direction and 2D projection can be derived without guessing.
 * Immutable: treat as a frozen coordinate system.
 */
export interface SketchPlane {
  origin: [number, number, number];
  normal: [number, number, number];
  xAxis: [number, number, number];
  yAxis: [number, number, number];
}

export interface ProfileObject extends BaseObject {
  type: 'profile';
  shape: 'polygon' | 'circle' | 'arc' | 'rectangle';
  /** @deprecated Use verticesWorld instead. Kept for legacy migration. */
  points?: [number, number][];
  /** @deprecated Use verticesWorld instead. */
  points3d?: [number, number, number][];
  /** Authoritative world-space vertices for the profile boundary. */
  verticesWorld?: [number, number, number][];
  /** The sketch plane this profile was drawn on. */
  plane?: SketchPlane;
  holes?: [number, number][][]; // inner loops (holes) for boolean results
  radius?: number; // circle/arc radius
  segments?: number; // circle/arc segments
  arcAngle?: number; // arc sweep angle in radians
  closed?: boolean; // whether polygon is closed
  extrudeHeight: number; // 0 = flat profile, >0 = extruded solid
  /** Extrusion direction override: +1 = along plane normal, -1 = against. Default +1. */
  extrudeDirection?: 1 | -1;
  profile2d?: import('@/engine/profile2d').Profile2D; // edge-based source geometry
}

export interface FaceGroup {
  id: string;
  triIndices: number[]; // triangle indices (each tri = 3 consecutive verts starting at triIndex*9)
  normal: [number, number, number];
  outerLoop: number[][]; // [[x,y,z], [x,y,z], ...] ordered boundary
  holes: number[][][]; // array of hole loops
}

export interface WallJunction {
  id: string;
  position: [number, number];         // XZ world position
  type: 'T' | 'CORNER' | 'CROSS' | 'OVERLAP' | 'END';
  wallIds: string[];                   // walls that meet at this junction
  tolerance: number;                   // snap tolerance used when resolving
  resolved: boolean;                   // whether geometry has been generated
}

export interface CSGObject extends BaseObject {
  type: 'csg';
  vertices: number[];
  normals: number[];
  faces?: FaceGroup[];
}

export interface OpeningObject extends BaseObject {
  type: 'door' | 'window' | 'sliding-door';
  wallId: string;
  t: number;
  width: number;
  height: number;
  sillHeight: number;
  panels?: number;
}

export interface GroupObject extends BaseObject {
  type: 'group';
  childIds: string[]; // IDs of member objects
}

export type ObjectType = WallObject | FloorObject | FurnitureObject | PrimitiveObject | ProfileObject | CSGObject | OpeningObject | GroupObject;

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

export interface ProfileObject extends BaseObject {
  type: 'profile';
  shape: 'polygon' | 'circle' | 'arc' | 'rectangle';
  points?: [number, number][]; // polygon/polyline vertices (XZ plane)
  holes?: [number, number][][]; // inner loops (holes) for boolean results
  radius?: number; // circle/arc radius
  segments?: number; // circle/arc segments
  arcAngle?: number; // arc sweep angle in radians
  closed?: boolean; // whether polygon is closed
  extrudeHeight: number; // 0 = flat profile, >0 = extruded solid
  profile2d?: import('@/engine/profile2d').Profile2D; // edge-based source geometry
}

export interface FaceGroup {
  id: string;
  triIndices: number[]; // triangle indices (each tri = 3 consecutive verts starting at triIndex*9)
  normal: [number, number, number];
  outerLoop: number[][]; // [[x,y,z], [x,y,z], ...] ordered boundary
  holes: number[][][]; // array of hole loops
}

export interface CSGObject extends BaseObject {
  type: 'csg';
  vertices: number[]; // flat [x,y,z, x,y,z, ...]
  normals: number[];  // flat [nx,ny,nz, ...]
  faces?: FaceGroup[]; // explicit face groups
}

export interface OpeningObject extends BaseObject {
  type: 'door' | 'window' | 'sliding-door';
  wallId: string; // which wall this opening belongs to
  t: number; // position along wall (0-1)
  width: number;
  height: number;
  sillHeight: number; // distance from floor (0 for doors)
  panels?: number; // number of panels (sliding doors: 2, 3, 4)
}

export type ObjectType = WallObject | FloorObject | FurnitureObject | PrimitiveObject | ProfileObject | CSGObject | OpeningObject;

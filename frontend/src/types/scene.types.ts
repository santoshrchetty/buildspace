import type { ObjectType, WallJunction } from './object.types';
import type { MaterialDef } from './material.types';
import type { CameraState } from './camera.types';

export interface Scene {
  camera: CameraState;
  objects: ObjectType[];
  materials: MaterialDef[];
  lights: Light[];
  settings: SceneSettings;
  junctions: WallJunction[];
}

export interface Light {
  id: string;
  type: 'ambient' | 'directional' | 'point' | 'spot';
  color: string;
  intensity: number;
  position?: [number, number, number];
}

import type { UnitSystem } from '@/constants/units';

export interface SceneSettings {
  gridVisible: boolean;
  snapEnabled: boolean;
  unit: UnitSystem;
  backgroundColor: string;
}

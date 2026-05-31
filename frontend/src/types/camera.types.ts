export type ViewPreset = 'isometric' | 'top' | 'front' | 'back' | 'bottom' | 'left' | 'right' | 'perspective';

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  mode: 'perspective' | 'orthographic';
  view: ViewPreset;
}

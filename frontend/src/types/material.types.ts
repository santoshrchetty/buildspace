export interface MaterialDef {
  id: string;
  name: string;
  type: 'standard' | 'basic' | 'phong';
  color: string;
  opacity: number;
  textureUrl?: string;
  roughness?: number;
  metalness?: number;
}

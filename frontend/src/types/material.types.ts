export type MaterialCategory =
  | 'Paint' | 'Wood' | 'Laminate' | 'Marble' | 'Granite'
  | 'Tile' | 'Glass' | 'Metal' | 'Fabric' | 'Stone' | 'Wallpaper' | 'Custom';

export interface MaterialDef {
  id: string;
  name: string;
  category: MaterialCategory;
  color: string;           // hex — used as diffuse / tint
  roughness: number;       // 0–1
  metalness: number;       // 0–1
  opacity: number;         // 0–1
  textureUrl?: string;     // future: URL to texture image
  normalMapUrl?: string;
  textureScale: number;    // UV tiling scale
  textureRotation: number; // degrees
  // Cost / spec
  costPerSqFt: number;     // ₹ per sq ft
  supplier?: string;
  finish?: string;         // e.g. "Matte", "Gloss", "Satin"
  // Meta
  isFavorite?: boolean;
  isCustom?: boolean;
  tags?: string[];
}

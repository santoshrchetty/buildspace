import type { MaterialDef, MaterialCategory } from '@/types/material.types';

// Built-in material presets — no external texture files needed.
// Colors approximate real-world appearance. textureUrl can be added later.

export const BUILTIN_MATERIALS: MaterialDef[] = [
  // ── Paint ──
  { id: 'paint_white',       name: 'Pure White',       category: 'Paint',     color: '#f8f8f8', roughness: 0.95, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 18,  finish: 'Matte' },
  { id: 'paint_offwhite',    name: 'Off White',         category: 'Paint',     color: '#f5f0e8', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 18,  finish: 'Matte' },
  { id: 'paint_beige',       name: 'Warm Beige',        category: 'Paint',     color: '#e8dcc8', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 20,  finish: 'Eggshell' },
  { id: 'paint_grey',        name: 'Cool Grey',         category: 'Paint',     color: '#b0b8c0', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 20,  finish: 'Matte' },
  { id: 'paint_charcoal',    name: 'Charcoal',          category: 'Paint',     color: '#3a3a3a', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 22,  finish: 'Matte' },
  { id: 'paint_sage',        name: 'Sage Green',        category: 'Paint',     color: '#a8b89a', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 22,  finish: 'Eggshell' },
  { id: 'paint_navy',        name: 'Navy Blue',         category: 'Paint',     color: '#2a3a5c', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 22,  finish: 'Satin' },
  { id: 'paint_terracotta',  name: 'Terracotta',        category: 'Paint',     color: '#c0674a', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 22,  finish: 'Matte' },

  // ── Wood ──
  { id: 'wood_oak',          name: 'Oak',               category: 'Wood',      color: '#c8a265', roughness: 0.7,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 280, finish: 'Satin', supplier: 'Greenply' },
  { id: 'wood_walnut',       name: 'Walnut',            category: 'Wood',      color: '#5c3d1e', roughness: 0.65, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 350, finish: 'Gloss',  supplier: 'Greenply' },
  { id: 'wood_teak',         name: 'Teak',              category: 'Wood',      color: '#a0703a', roughness: 0.6,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 420, finish: 'Satin', supplier: 'Century' },
  { id: 'wood_pine',         name: 'Pine',              category: 'Wood',      color: '#e0c090', roughness: 0.75, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 180, finish: 'Matte' },
  { id: 'wood_wenge',        name: 'Wenge',             category: 'Wood',      color: '#2e1e0f', roughness: 0.6,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 380, finish: 'Gloss' },
  { id: 'wood_maple',        name: 'Maple',             category: 'Wood',      color: '#f0d8a0', roughness: 0.7,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 260, finish: 'Satin' },

  // ── Laminate ──
  { id: 'lam_white_gloss',   name: 'White Gloss',       category: 'Laminate',  color: '#f8f8f8', roughness: 0.1,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 120, finish: 'Gloss',  supplier: 'Merino' },
  { id: 'lam_acrylic_white', name: 'Acrylic White',     category: 'Laminate',  color: '#ffffff', roughness: 0.05, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 180, finish: 'Gloss',  supplier: 'Durian' },
  { id: 'lam_woodgrain',     name: 'Wood Grain',        category: 'Laminate',  color: '#b88a50', roughness: 0.5,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 95,  finish: 'Satin', supplier: 'Merino' },
  { id: 'lam_concrete',      name: 'Concrete Look',     category: 'Laminate',  color: '#a0a0a0', roughness: 0.85, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 110, finish: 'Matte' },

  // ── Marble ──
  { id: 'marble_carrara',    name: 'Carrara White',     category: 'Marble',    color: '#f0ece8', roughness: 0.15, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 450, finish: 'Polished', supplier: 'Kajaria' },
  { id: 'marble_nero',       name: 'Nero Marquina',     category: 'Marble',    color: '#1a1a1a', roughness: 0.2,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 520, finish: 'Polished' },
  { id: 'marble_statuario',  name: 'Statuario',         category: 'Marble',    color: '#e8e4df', roughness: 0.12, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 600, finish: 'Polished' },
  { id: 'marble_green',      name: 'Green Onyx',        category: 'Marble',    color: '#6a8c6a', roughness: 0.18, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 480, finish: 'Polished' },

  // ── Granite ──
  { id: 'granite_black',     name: 'Black Galaxy',      category: 'Granite',   color: '#1c1c1c', roughness: 0.2,  metalness: 0.05, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 220, finish: 'Polished', supplier: 'RAK' },
  { id: 'granite_kashmir',   name: 'Kashmir White',     category: 'Granite',   color: '#d8cfc8', roughness: 0.25, metalness: 0,    opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 180, finish: 'Polished' },
  { id: 'granite_tan_brown', name: 'Tan Brown',         category: 'Granite',   color: '#7a4a30', roughness: 0.22, metalness: 0,    opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 160, finish: 'Polished' },
  { id: 'granite_quartz',    name: 'Quartz White',      category: 'Granite',   color: '#f0ede8', roughness: 0.18, metalness: 0,    opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 280, finish: 'Polished', supplier: 'Silestone' },

  // ── Tile ──
  { id: 'tile_white_metro',  name: 'White Metro',       category: 'Tile',      color: '#f0f0f0', roughness: 0.3,  metalness: 0, opacity: 1, textureScale: 0.5, textureRotation: 0, costPerSqFt: 65,  finish: 'Gloss',  supplier: 'Kajaria' },
  { id: 'tile_terracotta',   name: 'Terracotta Tile',   category: 'Tile',      color: '#b8613a', roughness: 0.8,  metalness: 0, opacity: 1, textureScale: 0.5, textureRotation: 0, costPerSqFt: 55,  finish: 'Matte' },
  { id: 'tile_hex_black',    name: 'Black Hex',         category: 'Tile',      color: '#2a2a2a', roughness: 0.35, metalness: 0, opacity: 1, textureScale: 0.4, textureRotation: 0, costPerSqFt: 90,  finish: 'Matte' },
  { id: 'tile_wood_look',    name: 'Wood Look Tile',    category: 'Tile',      color: '#b07840', roughness: 0.6,  metalness: 0, opacity: 1, textureScale: 0.8, textureRotation: 0, costPerSqFt: 85,  finish: 'Satin',  supplier: 'Somany' },
  { id: 'tile_cement_grey',  name: 'Cement Grey',       category: 'Tile',      color: '#8a8a8a', roughness: 0.85, metalness: 0, opacity: 1, textureScale: 0.5, textureRotation: 0, costPerSqFt: 70,  finish: 'Matte' },

  // ── Glass ──
  { id: 'glass_clear',       name: 'Clear Glass',       category: 'Glass',     color: '#c8e0f0', roughness: 0.05, metalness: 0.1, opacity: 0.25, textureScale: 1, textureRotation: 0, costPerSqFt: 150 },
  { id: 'glass_frosted',     name: 'Frosted Glass',     category: 'Glass',     color: '#e8f0f8', roughness: 0.6,  metalness: 0,   opacity: 0.5,  textureScale: 1, textureRotation: 0, costPerSqFt: 180 },
  { id: 'glass_smoked',      name: 'Smoked Glass',      category: 'Glass',     color: '#404050', roughness: 0.1,  metalness: 0.1, opacity: 0.4,  textureScale: 1, textureRotation: 0, costPerSqFt: 200 },
  { id: 'glass_mirror',      name: 'Mirror',            category: 'Glass',     color: '#d0e0e8', roughness: 0.02, metalness: 0.9, opacity: 1,    textureScale: 1, textureRotation: 0, costPerSqFt: 120, finish: 'Polished' },

  // ── Metal ──
  { id: 'metal_brushed_ss',  name: 'Brushed Steel',     category: 'Metal',     color: '#c0c8d0', roughness: 0.4,  metalness: 0.95, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 320, finish: 'Brushed' },
  { id: 'metal_chrome',      name: 'Chrome',            category: 'Metal',     color: '#d8e0e8', roughness: 0.05, metalness: 1,    opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 280, finish: 'Polished' },
  { id: 'metal_copper',      name: 'Copper',            category: 'Metal',     color: '#b87040', roughness: 0.3,  metalness: 0.9,  opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 380, finish: 'Satin' },
  { id: 'metal_black_matte', name: 'Black Matte Metal', category: 'Metal',     color: '#1a1a1a', roughness: 0.7,  metalness: 0.8,  opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 300, finish: 'Matte' },

  // ── Fabric ──
  { id: 'fabric_linen',      name: 'Natural Linen',     category: 'Fabric',    color: '#d8c8a8', roughness: 0.95, metalness: 0, opacity: 1, textureScale: 0.3, textureRotation: 0, costPerSqFt: 80 },
  { id: 'fabric_velvet_blue',name: 'Navy Velvet',       category: 'Fabric',    color: '#1e3a5f', roughness: 0.98, metalness: 0, opacity: 1, textureScale: 0.3, textureRotation: 0, costPerSqFt: 150 },
  { id: 'fabric_grey_wool',  name: 'Grey Wool',         category: 'Fabric',    color: '#7a7a7a', roughness: 0.98, metalness: 0, opacity: 1, textureScale: 0.3, textureRotation: 0, costPerSqFt: 120 },

  // ── Stone ──
  { id: 'stone_sandstone',   name: 'Sandstone',         category: 'Stone',     color: '#c8a870', roughness: 0.9,  metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 130, finish: 'Natural' },
  { id: 'stone_slate',       name: 'Slate',             category: 'Stone',     color: '#4a4a50', roughness: 0.85, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 160, finish: 'Natural' },
  { id: 'stone_limestone',   name: 'Limestone',         category: 'Stone',     color: '#d8d0b8', roughness: 0.88, metalness: 0, opacity: 1, textureScale: 1, textureRotation: 0, costPerSqFt: 200, finish: 'Honed' },

  // ── Wallpaper ──
  { id: 'wp_geometric',      name: 'Geometric Gold',    category: 'Wallpaper', color: '#c8a840', roughness: 0.6,  metalness: 0.2, opacity: 1, textureScale: 0.5, textureRotation: 0, costPerSqFt: 45 },
  { id: 'wp_floral',         name: 'Floral Cream',      category: 'Wallpaper', color: '#f0e8d8', roughness: 0.8,  metalness: 0,   opacity: 1, textureScale: 0.5, textureRotation: 0, costPerSqFt: 38 },
  { id: 'wp_grasscloth',     name: 'Grasscloth',        category: 'Wallpaper', color: '#b8a878', roughness: 0.95, metalness: 0,   opacity: 1, textureScale: 0.4, textureRotation: 0, costPerSqFt: 55 },
];

export const MATERIAL_CATEGORIES: MaterialCategory[] = [
  'Paint', 'Wood', 'Laminate', 'Marble', 'Granite',
  'Tile', 'Glass', 'Metal', 'Fabric', 'Stone', 'Wallpaper', 'Custom',
];

// Room-type material recommendations
export const ROOM_RECOMMENDATIONS: Record<string, string[]> = {
  bathroom: ['tile_white_metro', 'tile_hex_black', 'marble_carrara', 'stone_slate', 'glass_frosted'],
  kitchen:  ['granite_quartz', 'granite_black', 'tile_cement_grey', 'lam_acrylic_white', 'lam_woodgrain'],
  bedroom:  ['paint_beige', 'paint_sage', 'wood_oak', 'fabric_linen', 'wp_floral'],
  living:   ['paint_offwhite', 'marble_carrara', 'wood_walnut', 'fabric_velvet_blue', 'metal_brushed_ss'],
  office:   ['paint_grey', 'lam_concrete', 'metal_black_matte', 'wood_wenge', 'glass_frosted'],
};

// AI style packs: map style name → object-type → materialId
export const STYLE_PACKS: Record<string, Record<string, string>> = {
  luxury: {
    wall:    'marble_statuario',
    floor:   'marble_carrara',
    cabinet: 'wood_walnut',
    counter: 'granite_quartz',
    trim:    'metal_chrome',
  },
  minimal: {
    wall:    'paint_white',
    floor:   'tile_cement_grey',
    cabinet: 'lam_white_gloss',
    counter: 'granite_kashmir',
    trim:    'metal_brushed_ss',
  },
  rustic: {
    wall:    'stone_sandstone',
    floor:   'wood_teak',
    cabinet: 'wood_oak',
    counter: 'granite_tan_brown',
    trim:    'metal_copper',
  },
  modern: {
    wall:    'paint_charcoal',
    floor:   'stone_slate',
    cabinet: 'lam_concrete',
    counter: 'granite_black',
    trim:    'metal_black_matte',
  },
};


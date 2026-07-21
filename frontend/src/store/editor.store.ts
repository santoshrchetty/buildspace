/**
 * Editor Store — SERIALIZABLE DATA ONLY
 *
 * Do NOT store Three.js instances (Mesh, Scene, Material, Geometry).
 * Store plain descriptors (strings, numbers, arrays).
 * Three.js objects are created at render time in workspace/ components.
 */

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { v4 as uuid } from 'uuid';
import type { Scene, ObjectType, MaterialDef, Light, SceneSettings, CameraState, WallJunction } from '@/types';
import type { ToolType } from '@/constants/toolbar';
import { TOOLS, EDITOR } from '@/constants';
import { resolveWallJunctions } from '@/engine/wallJunctions';
import { BUILTIN_MATERIALS } from '@/engine/materialLibrary';
import { invalidateSceneTree } from '@/engine/quadTree';

// --- History for undo/redo ---

interface HistoryEntry {
  objects: ObjectType[];
  materials: MaterialDef[];
  lights: Light[];
  junctions: WallJunction[];
}

// --- Store State ---

interface EditorState {
  // Project metadata
  projectId: string | null;
  projectName: string;
  isDirty: boolean;

  // Scene
  scene: Scene;

  // Junction store (derived from walls, kept in sync)
  junctions: WallJunction[];
  resolveJunctions: () => void;

  // Selection & tools
  selectedIds: string[];
  selectedId: string | null; // convenience: first selected or null
  activeTool: ToolType;
  recentMaterialIds: string[];

  // VCB (Value Control Box) — live measurement display from engine
  vcbDisplay: string;
  vcbLabel: string;
  cursorWorldPos: [number, number, number];
  setVcbDisplay: (text: string) => void;
  setVcbLabel: (label: string) => void;
  setCursorWorldPos: (pos: [number, number, number]) => void;

  // Undo/redo
  history: HistoryEntry[];
  historyIndex: number;

  // Actions — scene
  addObject: (obj: ObjectType) => void;
  appendToLine: (id: string, point3d: [number, number, number]) => void;
  updateObject: (id: string, updates: Partial<ObjectType>) => void;
  updateObjectSilent: (id: string, updates: Partial<ObjectType>) => void;
  commitHistory: () => void;
  deleteObject: (id: string) => void;
  addMaterial: (mat: MaterialDef) => void;
  updateMaterial: (id: string, updates: Partial<MaterialDef>) => void;
  applyMaterial: (objectIds: string[], materialId: string) => void;
  toggleFavorite: (materialId: string) => void;
  groupObjects: (ids: string[]) => void;
  ungroupObjects: (groupId: string) => void;
  addLight: (light: Light) => void;
  updateSettings: (settings: Partial<SceneSettings>) => void;
  updateCamera: (camera: Partial<CameraState>) => void;

  // Actions — selection & tools
  select: (id: string | null) => void;
  selectMultiple: (ids: string[]) => void;
  selectAll: () => void;
  setTool: (tool: ToolType) => void;

  // Actions — undo/redo
  undo: () => void;
  redo: () => void;

  // Actions — project
  setProject: (id: string, name: string, scene: Scene) => void;
  setDirty: (dirty: boolean) => void;
  getSceneData: () => Scene;
}

// --- Default scene ---

const defaultScene: Scene = {
  camera: {
    position: [10, 10, 10],
    target: [0, 0, 0],
    fov: EDITOR.CAMERA_FOV,
    mode: 'orthographic',
    view: 'isometric',
  },
  objects: [],
  materials: BUILTIN_MATERIALS.map(m => ({ ...m })),
  lights: [
    { id: uuid(), type: 'ambient', color: '#ffffff', intensity: 0.5 },
    { id: uuid(), type: 'directional', color: '#ffffff', intensity: 0.8, position: [5, 10, 5] },
  ],
  settings: {
    gridVisible: true,
    snapEnabled: true,
    unit: 'm',
    backgroundColor: '#f0f0f0',
  },
  junctions: [],
};

// --- Helper: snapshot for history ---

function snapshot(scene: Scene, junctions: WallJunction[]): HistoryEntry {
  return {
    objects: JSON.parse(JSON.stringify(scene.objects)),
    materials: JSON.parse(JSON.stringify(scene.materials)),
    lights: JSON.parse(JSON.stringify(scene.lights)),
    junctions: JSON.parse(JSON.stringify(junctions)),
  };
}

// --- Store ---

export const useEditorStore = create<EditorState>()(
  immer((set, get) => ({
    projectId: null,
    projectName: 'Untitled Project',
    isDirty: false,

    scene: defaultScene,
    junctions: [],

    selectedIds: [],
    selectedId: null,
    activeTool: TOOLS.SELECT,
    recentMaterialIds: [],

    vcbDisplay: '',
    vcbLabel: 'Length',
    cursorWorldPos: [0, 0, 0],
    setVcbDisplay: (text) => set((state) => { state.vcbDisplay = text; }),
    setVcbLabel: (label) => set((state) => { state.vcbLabel = label; }),
    setCursorWorldPos: (pos) => set((state) => { state.cursorWorldPos = pos; }),

    history: [snapshot(defaultScene, [])],
    historyIndex: 0,

    // --- Scene actions ---

    addObject: (obj) =>
      set((state) => {
        state.scene.objects.push(obj);
        if (obj.type === 'wall') recomputeJunctions(state);
        pushHistory(state);
        state.isDirty = true;
        invalidateSceneTree();
      }),

    appendToLine: (id, point3d) =>
      set((state) => {
        const idx = state.scene.objects.findIndex((o) => o.id === id);
        if (idx === -1) return;
        const obj = state.scene.objects[idx] as import('@/types').ProfileObject;
        if (obj.type !== 'profile' || !obj.points3d) return;
        obj.points3d = [...obj.points3d, point3d];
        pushHistory(state);
        state.isDirty = true;
        invalidateSceneTree();
      }),

    updateObject: (id, updates) =>
      set((state) => {
        const idx = state.scene.objects.findIndex((o) => o.id === id);
        if (idx === -1) return;
        Object.assign(state.scene.objects[idx], updates);
        if (state.scene.objects[idx].type === 'wall') recomputeJunctions(state);
        pushHistory(state);
        state.isDirty = true;
        invalidateSceneTree();
      }),

    updateObjectSilent: (id, updates) =>
      set((state) => {
        const idx = state.scene.objects.findIndex((o) => o.id === id);
        if (idx === -1) return;
        Object.assign(state.scene.objects[idx], updates);
        if (state.scene.objects[idx].type === 'wall') recomputeJunctions(state);
        state.isDirty = true;
        invalidateSceneTree();
      }),

    commitHistory: () =>
      set((state) => {
        pushHistory(state);
      }),

    deleteObject: (id) =>
      set((state) => {
        const obj = state.scene.objects.find(o => o.id === id);
        state.scene.objects = state.scene.objects.filter((o) => o.id !== id);
        state.selectedIds = state.selectedIds.filter((sid) => sid !== id);
        state.selectedId = state.selectedIds[0] ?? null;
        if (obj?.type === 'wall') recomputeJunctions(state);
        pushHistory(state);
        state.isDirty = true;
        invalidateSceneTree();
      }),

    addMaterial: (mat) =>
      set((state) => {
        state.scene.materials.push(mat);
        state.isDirty = true;
      }),

    updateMaterial: (id, updates) =>
      set((state) => {
        const idx = state.scene.materials.findIndex((m) => m.id === id);
        if (idx !== -1) Object.assign(state.scene.materials[idx], updates);
        state.isDirty = true;
      }),

    applyMaterial: (objectIds, materialId) =>
      set((state) => {
        for (const id of objectIds) {
          const idx = state.scene.objects.findIndex((o) => o.id === id);
          if (idx !== -1) state.scene.objects[idx].materialId = materialId;
        }
        // Track recently used (max 8, most recent first)
        state.recentMaterialIds = [
          materialId,
          ...state.recentMaterialIds.filter((id) => id !== materialId),
        ].slice(0, 8);
        pushHistory(state);
        state.isDirty = true;
      }),

    toggleFavorite: (materialId) =>
      set((state) => {
        const idx = state.scene.materials.findIndex((m) => m.id === materialId);
        if (idx !== -1) {
          state.scene.materials[idx].isFavorite = !state.scene.materials[idx].isFavorite;
        }
      }),

    groupObjects: (ids) =>
      set((state) => {
        if (ids.length < 2) return;
        const members = state.scene.objects.filter((o) => ids.includes(o.id));
        if (members.length < 2) return;
        // Compute centroid of bounding boxes
        const cx = members.reduce((s, o) => s + o.position[0], 0) / members.length;
        const cy = members.reduce((s, o) => s + o.position[1], 0) / members.length;
        const cz = members.reduce((s, o) => s + o.position[2], 0) / members.length;
        const group: import('@/types').GroupObject = {
          id: uuid(),
          type: 'group',
          name: 'Group',
          position: [cx, cy, cz],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          childIds: ids,
          visible: true,
          locked: false,
        };
        state.scene.objects.push(group);
        state.selectedIds = [group.id];
        state.selectedId = group.id;
        pushHistory(state);
        state.isDirty = true;
      }),

    ungroupObjects: (groupId) =>
      set((state) => {
        const idx = state.scene.objects.findIndex((o) => o.id === groupId && o.type === 'group');
        if (idx === -1) return;
        const group = state.scene.objects[idx] as import('@/types').GroupObject;
        state.scene.objects.splice(idx, 1);
        state.selectedIds = group.childIds;
        state.selectedId = group.childIds[0] ?? null;
        pushHistory(state);
        state.isDirty = true;
      }),

    addLight: (light) =>
      set((state) => {
        state.scene.lights.push(light);
        state.isDirty = true;
      }),

    updateSettings: (settings) =>
      set((state) => {
        Object.assign(state.scene.settings, settings);
      }),

    updateCamera: (camera) =>
      set((state) => {
        Object.assign(state.scene.camera, camera);
      }),

    resolveJunctions: () =>
      set((state) => {
        recomputeJunctions(state);
      }),

    // --- Selection & tools ---

    select: (id) =>
      set((state) => {
        state.selectedIds = id ? [id] : [];
        state.selectedId = id;
      }),

    selectMultiple: (ids) =>
      set((state) => {
        state.selectedIds = ids;
        state.selectedId = ids[0] ?? null;
      }),

    selectAll: () =>
      set((state) => {
        state.selectedIds = state.scene.objects.map((o) => o.id);
        state.selectedId = state.scene.objects[0]?.id ?? null;
      }),

    setTool: (tool) =>
      set((state) => {
        state.activeTool = tool;
        if (tool !== TOOLS.SELECT && tool !== TOOLS.SELECTWINDOW && tool !== TOOLS.MOVE && tool !== TOOLS.COPY && tool !== TOOLS.EXTRUDE && tool !== TOOLS.PUSHPULL && tool !== TOOLS.VERTEX) {
          state.selectedIds = [];
          state.selectedId = null;
        }
      }),

    // --- Undo/redo ---

    undo: () =>
      set((state) => {
        if (state.historyIndex <= 0) return;
        state.historyIndex--;
        const entry = state.history[state.historyIndex];
        state.scene.objects = JSON.parse(JSON.stringify(entry.objects));
        state.scene.materials = JSON.parse(JSON.stringify(entry.materials));
        state.scene.lights = JSON.parse(JSON.stringify(entry.lights));
        state.junctions = JSON.parse(JSON.stringify(entry.junctions ?? []));
        state.isDirty = true;
      }),

    redo: () =>
      set((state) => {
        if (state.historyIndex >= state.history.length - 1) return;
        state.historyIndex++;
        const entry = state.history[state.historyIndex];
        state.scene.objects = JSON.parse(JSON.stringify(entry.objects));
        state.scene.materials = JSON.parse(JSON.stringify(entry.materials));
        state.scene.lights = JSON.parse(JSON.stringify(entry.lights));
        state.junctions = JSON.parse(JSON.stringify(entry.junctions ?? []));
        state.isDirty = true;
      }),

    // --- Project ---

    setProject: (id, name, scene) =>
      set((state) => {
        state.projectId = id;
        state.projectName = name;
        // Merge: keep all built-ins (with any saved favorite flags), prepend saved custom materials
        const savedCustom = (scene.materials ?? []).filter((m) => m.isCustom);
        const builtins = BUILTIN_MATERIALS.map((m) => {
          const saved = scene.materials?.find((s) => s.id === m.id);
          return saved ? { ...m, isFavorite: saved.isFavorite } : { ...m };
        });
        state.scene = { ...scene, junctions: scene.junctions ?? [], materials: [...builtins, ...savedCustom] };
        state.selectedIds = [];
        state.selectedId = null;
        state.isDirty = false;
        recomputeJunctions(state);
        state.history = [snapshot(state.scene, state.junctions)];
        state.historyIndex = 0;
      }),

    setDirty: (dirty) =>
      set((state) => {
        state.isDirty = dirty;
      }),

    getSceneData: () => get().scene,
  }))
);

// --- Internal: push history entry (called inside immer draft) ---

function pushHistory(state: EditorState) {
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push({
    objects: JSON.parse(JSON.stringify(state.scene.objects)),
    materials: JSON.parse(JSON.stringify(state.scene.materials)),
    lights: JSON.parse(JSON.stringify(state.scene.lights)),
    junctions: JSON.parse(JSON.stringify(state.junctions)),
  });
  state.historyIndex = state.history.length - 1;

  if (state.history.length > 50) {
    state.history = state.history.slice(state.history.length - 50);
    state.historyIndex = state.history.length - 1;
  }
}

/** Recompute all wall junctions and write results back into state. */
function recomputeJunctions(state: EditorState) {
  const walls = state.scene.objects.filter((o): o is import('@/types').WallObject => o.type === 'wall');
  const { junctions, wallJunctionIds } = resolveWallJunctions(walls);

  // Write junctions into state
  state.junctions = junctions;
  state.scene.junctions = junctions;

  // Update each wall's junctionIds
  for (const wall of walls) {
    const idx = state.scene.objects.findIndex(o => o.id === wall.id);
    if (idx !== -1) {
      (state.scene.objects[idx] as import('@/types').WallObject).junctionIds =
        wallJunctionIds.get(wall.id) ?? [];
    }
  }
}

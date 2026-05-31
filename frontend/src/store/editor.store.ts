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
import type { Scene, ObjectType, MaterialDef, Light, SceneSettings, CameraState } from '@/types';
import type { ToolType } from '@/constants/toolbar';
import { TOOLS, EDITOR } from '@/constants';

// --- History for undo/redo ---

interface HistoryEntry {
  objects: ObjectType[];
  materials: MaterialDef[];
  lights: Light[];
}

// --- Store State ---

interface EditorState {
  // Project metadata
  projectId: string | null;
  projectName: string;
  isDirty: boolean;

  // Scene
  scene: Scene;

  // Selection & tools
  selectedIds: string[];
  selectedId: string | null; // convenience: first selected or null
  activeTool: ToolType;

  // Undo/redo
  history: HistoryEntry[];
  historyIndex: number;

  // Actions — scene
  addObject: (obj: ObjectType) => void;
  updateObject: (id: string, updates: Partial<ObjectType>) => void;
  updateObjectSilent: (id: string, updates: Partial<ObjectType>) => void;
  commitHistory: () => void;
  deleteObject: (id: string) => void;
  addMaterial: (mat: MaterialDef) => void;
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
  materials: [],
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
};

// --- Helper: snapshot for history ---

function snapshot(scene: Scene): HistoryEntry {
  return {
    objects: JSON.parse(JSON.stringify(scene.objects)),
    materials: JSON.parse(JSON.stringify(scene.materials)),
    lights: JSON.parse(JSON.stringify(scene.lights)),
  };
}

// --- Store ---

export const useEditorStore = create<EditorState>()(
  immer((set, get) => ({
    projectId: null,
    projectName: 'Untitled Project',
    isDirty: false,

    scene: defaultScene,

    selectedIds: [],
    selectedId: null,
    activeTool: TOOLS.SELECT,

    history: [snapshot(defaultScene)],
    historyIndex: 0,

    // --- Scene actions ---

    addObject: (obj) =>
      set((state) => {
        state.scene.objects.push(obj);
        pushHistory(state);
        state.isDirty = true;
      }),

    updateObject: (id, updates) =>
      set((state) => {
        const idx = state.scene.objects.findIndex((o) => o.id === id);
        if (idx === -1) return;
        Object.assign(state.scene.objects[idx], updates);
        pushHistory(state);
        state.isDirty = true;
      }),

    updateObjectSilent: (id, updates) =>
      set((state) => {
        const idx = state.scene.objects.findIndex((o) => o.id === id);
        if (idx === -1) return;
        Object.assign(state.scene.objects[idx], updates);
        state.isDirty = true;
      }),

    commitHistory: () =>
      set((state) => {
        pushHistory(state);
      }),

    deleteObject: (id) =>
      set((state) => {
        state.scene.objects = state.scene.objects.filter((o) => o.id !== id);
        state.selectedIds = state.selectedIds.filter((sid) => sid !== id);
        state.selectedId = state.selectedIds[0] ?? null;
        pushHistory(state);
        state.isDirty = true;
      }),

    addMaterial: (mat) =>
      set((state) => {
        state.scene.materials.push(mat);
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
        if (tool !== TOOLS.SELECT && tool !== TOOLS.MOVE && tool !== TOOLS.COPY && tool !== TOOLS.EXTRUDE && tool !== TOOLS.PUSHPULL) {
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
        state.isDirty = true;
      }),

    // --- Project ---

    setProject: (id, name, scene) =>
      set((state) => {
        state.projectId = id;
        state.projectName = name;
        state.scene = scene;
        state.selectedIds = [];
        state.selectedId = null;
        state.isDirty = false;
        state.history = [snapshot(scene)];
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
  // Truncate any redo entries
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push({
    objects: JSON.parse(JSON.stringify(state.scene.objects)),
    materials: JSON.parse(JSON.stringify(state.scene.materials)),
    lights: JSON.parse(JSON.stringify(state.scene.lights)),
  });
  state.historyIndex = state.history.length - 1;

  // Cap history at 50 entries
  if (state.history.length > 50) {
    state.history = state.history.slice(state.history.length - 50);
    state.historyIndex = state.history.length - 1;
  }
}

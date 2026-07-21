/**
 * CADEngine: R3F bridge component that instantiates the imperative engine
 * and syncs it with the React/Zustand world.
 *
 * Responsibilities:
 * - Creates TopologyGraph, GeometryRenderer, InferenceEngine, ToolManager, Viewport
 * - Calls geoRenderer.sync() every frame via useFrame
 * - Syncs Zustand activeTool → ToolManager
 * - Exposes engine singleton for other components (VCB overlay, etc.)
 */

'use client';

import { useEffect, useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { useEditorStore } from '@/store';
import { onVCBInput } from '@/components/UIWorkspace';
import { TopologyGraph } from '@/engine/TopologyGraph';
import { GeometryRenderer } from '@/engine/GeometryRenderer';
import { InferenceEngine, type CameraRef } from '@/engine/inference';
import { ToolManager } from '@/engine/ToolManager';
import { Viewport } from '@/engine/Viewport';
import { LineTool } from '@/engine/LineTool';
import { PushPullTool } from '@/engine/PushPullTool';
import { SelectTool, type WindowRect } from '@/engine/SelectTool';
import { EraseTool } from '@/engine/EraseTool';
import { TrimTool } from '@/engine/TrimTool';
import { MoveTool } from '@/engine/MoveTool';
import { RectangleTool } from '@/engine/RectangleTool';
import { SnapIndicator } from '@/engine/SnapIndicator';
import { EqualLengthIndicator } from '@/engine/EqualLengthIndicator';
import { InferenceLineIndicator } from '@/engine/InferenceLineIndicator';
import { SelectionHighlight } from '@/engine/SelectionHighlight';

// ─── Singleton engine instances ──────────────────────────────────────────────

let _graph: TopologyGraph | null = null;
let _geoRenderer: GeometryRenderer | null = null;
let _inference: InferenceEngine | null = null;
let _toolManager: ToolManager | null = null;
let _viewport: Viewport | null = null;
let _snapIndicator: SnapIndicator | null = null;
let _equalLengthIndicator: EqualLengthIndicator | null = null;
let _inferenceLineIndicator: InferenceLineIndicator | null = null;
let _selectionHighlight: SelectionHighlight | null = null;

let _selectTool: SelectTool | null = null;

export function getGraph(): TopologyGraph | null { return _graph; }
export function getToolManager(): ToolManager | null { return _toolManager; }
export function getRenderer(): GeometryRenderer | null { return _geoRenderer; }
export function getSelectTool(): SelectTool | null { return _selectTool; }

/**
 * Attempt to solidify the current geometry.
 * Validates manifold, orients normals outward, returns Solid descriptor or null.
 */
export function makeSolid() {
  if (!_graph) return null;
  const solid = _graph.toSolid();
  if (solid && _geoRenderer) _geoRenderer.markDirty();
  return solid;
}

/**
 * Query current geometry status without modifying it.
 */
export function queryGeometryStatus() {
  if (!_graph) return null;
  return {
    vertices: _graph.getVertexCount(),
    edges: _graph.getEdgeCount(),
    faces: _graph.getFaceCount(),
    isManifold: _graph.isManifold(),
    isSolid: _graph.isSolid(),
    nakedEdges: _graph.getNakedEdges().length,
  };
}

// ─── R3F Component ───────────────────────────────────────────────────────────

interface CADEngineProps {
  onWindowRect?: (rect: WindowRect | null) => void;
}

export function CADEngine({ onWindowRect }: CADEngineProps = {}) {
  const { scene, camera, gl } = useThree();
  const activeTool = useEditorStore((s) => s.activeTool);
  const initialized = useRef(false);
  const cursorWorldRef = useRef<import('three').Vector3 | null>(null);

  // Initialize once
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const canvas = gl.domElement;

    // CameraRef proxy — always resolves to current R3F camera
    const cameraRef: CameraRef = {
      get current() { return camera as any; }
    };

    // Core data
    _graph = new TopologyGraph();

    // Renderer
    _geoRenderer = new GeometryRenderer(scene, _graph);

    // Inference
    _inference = new InferenceEngine(
      _graph,
      cameraRef,
      () => canvas.clientWidth,
      () => canvas.clientHeight
    );

    // Tool management
    _toolManager = new ToolManager();

    // Snap indicator
    _snapIndicator = new SnapIndicator(scene);
    _equalLengthIndicator = new EqualLengthIndicator(scene);
    _inferenceLineIndicator = new InferenceLineIndicator(scene);
    _selectionHighlight = new SelectionHighlight(scene);

    // Register tools
    const lineTool = new LineTool(scene, _graph, _inference, _geoRenderer, cameraRef);
    lineTool.onVcbUpdate((text) => useEditorStore.getState().setVcbDisplay(text));
    lineTool.onSnap((point, color) => {
      if (point && _snapIndicator) _snapIndicator.show(point, color, camera);
      else _snapIndicator?.hide();
    });
    lineTool.onCursorWorld((point) => {
      cursorWorldRef.current = point;
    });
    lineTool.onCommit(() => {
      cursorWorldRef.current = null;
    });
    lineTool.onEqualLength((posA, posB) => {
      if (posA && _equalLengthIndicator) _equalLengthIndicator.show(posA, posB, camera);
      else _equalLengthIndicator?.hide();
    });
    _toolManager.register(lineTool);

    const pushPullTool = new PushPullTool(_graph, _geoRenderer);
    _toolManager.register(pushPullTool);

    const selectTool = new SelectTool(
      _graph, _selectionHighlight!,
      cameraRef,
      () => canvas.clientWidth,
      () => canvas.clientHeight,
      _geoRenderer,
    );
    _selectTool = selectTool;
    _toolManager.register(selectTool);
    selectTool.onWindowRect((rect) => onWindowRect?.(rect));

    const eraseTool = new EraseTool(
      _graph, _geoRenderer, _selectionHighlight!,
      cameraRef,
      () => canvas.clientWidth,
      () => canvas.clientHeight,
    );
    _toolManager.register(eraseTool);

    const trimTool = new TrimTool(
      _graph, _geoRenderer, _selectionHighlight!,
      cameraRef,
      () => canvas.clientWidth,
      () => canvas.clientHeight,
    );
    _toolManager.register(trimTool);

    const moveTool = new MoveTool(
      _graph, _geoRenderer, _selectionHighlight!,
      () => selectTool.getSelectedEdgeIds(),
      () => selectTool.getSelectedFaceIds(),
      cameraRef,
    );
    moveTool.onVcbUpdate((text) => useEditorStore.getState().setVcbDisplay(text));
    _toolManager.register(moveTool);

    const rectTool = new RectangleTool(scene, _graph, _inference, _geoRenderer, cameraRef);
    rectTool.onSnap((point, color) => {
      if (point && _snapIndicator) _snapIndicator.show(point, color, camera);
      else _snapIndicator?.hide();
    });
    rectTool.onVcbUpdate((text) => useEditorStore.getState().setVcbDisplay(text));
    _toolManager.register(rectTool);

    // Subscribe to VCB input from UI
    const unsubVcb = onVCBInput((event) => {
      lineTool.handleVcbCommit(event.value);
    });

    // Viewport (DOM event bridge)
    _viewport = new Viewport(canvas, cameraRef, _toolManager);

    return () => {
      unsubVcb();
      _viewport?.dispose();
      _geoRenderer?.dispose();
      _snapIndicator?.dispose();
      _equalLengthIndicator?.dispose();
      _inferenceLineIndicator?.dispose();
      _selectionHighlight?.dispose();
      _viewport = null;
      _geoRenderer = null;
      _inference = null;
      _toolManager = null;
      _graph = null;
      _snapIndicator = null;
      _equalLengthIndicator = null;
      _inferenceLineIndicator = null;
      _selectionHighlight = null;
      _selectTool = null;
      initialized.current = false;
    };
  }, [scene, camera, gl]);

  // Sync Zustand activeTool → ToolManager
  useEffect(() => {
    if (!_toolManager) return;
    // Map Zustand tool names to engine tool names
    if (activeTool === 'line' || activeTool === 'simpleline') {
      _toolManager.setActiveTool('line');
    } else if (activeTool === 'pushpull') {
      _toolManager.setActiveTool('pushpull');
    } else if (activeTool === 'select' || activeTool === 'selectwindow') {
      _toolManager.setActiveTool('select');
    } else if (activeTool === 'erase') {
      _toolManager.setActiveTool('erase');
    } else if (activeTool === 'trim') {
      _toolManager.setActiveTool('trim');
    } else if (activeTool === 'move') {
      _toolManager.setActiveTool('move');
    } else if (activeTool === 'rectangle') {
      _toolManager.setActiveTool('rect');
    } else {
      _toolManager.setActiveTool(''); // deactivate
    }
  }, [activeTool]);

  // Sync geometry every frame (only rebuilds when dirty)
  useFrame(() => {
    _geoRenderer?.sync();
    if (_inferenceLineIndicator && _inference) {
      _inferenceLineIndicator.update(_inference.getInferenceRays(), cursorWorldRef.current ?? null);
    }
  });

  return null;
}

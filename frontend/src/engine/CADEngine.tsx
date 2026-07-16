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
import { SnapIndicator } from '@/engine/SnapIndicator';

// ─── Singleton engine instances ──────────────────────────────────────────────

let _graph: TopologyGraph | null = null;
let _geoRenderer: GeometryRenderer | null = null;
let _inference: InferenceEngine | null = null;
let _toolManager: ToolManager | null = null;
let _viewport: Viewport | null = null;
let _snapIndicator: SnapIndicator | null = null;

export function getGraph(): TopologyGraph | null { return _graph; }
export function getToolManager(): ToolManager | null { return _toolManager; }
export function getRenderer(): GeometryRenderer | null { return _geoRenderer; }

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

export function CADEngine() {
  const { scene, camera, gl } = useThree();
  const activeTool = useEditorStore((s) => s.activeTool);
  const initialized = useRef(false);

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

    // Register tools
    const lineTool = new LineTool(scene, _graph, _inference, _geoRenderer, cameraRef);
    lineTool.onVcbUpdate((text) => useEditorStore.getState().setVcbDisplay(text));
    lineTool.onSnap((point, color) => {
      if (point && _snapIndicator) {
        _snapIndicator.show(point, color, camera);
      } else {
        _snapIndicator?.hide();
      }
    });
    _toolManager.register(lineTool);

    const pushPullTool = new PushPullTool(_graph, _geoRenderer);
    _toolManager.register(pushPullTool);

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
      _viewport = null;
      _geoRenderer = null;
      _inference = null;
      _toolManager = null;
      _graph = null;
      _snapIndicator = null;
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
    } else {
      _toolManager.setActiveTool(''); // deactivate
    }
  }, [activeTool]);

  // Sync geometry every frame (only rebuilds when dirty)
  useFrame(() => {
    _geoRenderer?.sync();
  });

  return null; // No JSX — purely imperative
}

'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { useEditorStore } from '@/store';
import { getGraph, getRenderer } from '@/engine/CADEngine';

// Poll the imperative graph every animation frame so canUndo/canRedo stay fresh.
function subscribeToGraph(cb: () => void) {
  let raf: number;
  function tick() { cb(); raf = requestAnimationFrame(tick); }
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
function getGraphSnapshot() {
  const g = getGraph();
  return g ? `${g.canUndo()}-${g.canRedo()}` : 'null';
}

export function useUndoRedo() {
  // Re-render when graph undo/redo availability changes
  useSyncExternalStore(subscribeToGraph, getGraphSnapshot, () => 'null');

  const storeCanUndo = useEditorStore((s) => s.historyIndex > 0);
  const storeCanRedo = useEditorStore((s) => s.historyIndex < s.history.length - 1);
  const storeUndo = useEditorStore((s) => s.undo);
  const storeRedo = useEditorStore((s) => s.redo);

  const graph = getGraph();
  const canUndo = (graph?.canUndo() ?? false) || storeCanUndo;
  const canRedo = (graph?.canRedo() ?? false) || storeCanRedo;

  const undo = useCallback(() => {
    const g = getGraph();
    const renderer = getRenderer();
    if (g && g.canUndo()) { g.undo(); renderer?.markDirty(); }
    else storeUndo();
  }, [storeUndo]);

  const redo = useCallback(() => {
    const g = getGraph();
    const renderer = getRenderer();
    if (g && g.canRedo()) { g.redo(); renderer?.markDirty(); }
    else storeRedo();
  }, [storeRedo]);

  return { canUndo, canRedo, undo, redo };
}

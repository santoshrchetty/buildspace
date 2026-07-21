'use client';

import { useEffect } from 'react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import type { ObjectType } from '@/types';
import { makeSolid, queryGeometryStatus, getGraph, getRenderer, getSelectTool } from '@/engine/CADEngine';

function showToast(message: string) {
  const existing = document.getElementById('cad-toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'cad-toast';
  el.textContent = message;
  Object.assign(el.style, {
    position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
    background: '#1a1a1a', color: '#fff', padding: '8px 16px', borderRadius: '6px',
    fontSize: '13px', fontFamily: 'system-ui', zIndex: '9999', pointerEvents: 'none',
    opacity: '0', transition: 'opacity 0.2s',
  });
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = '1'; });
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 200); }, 3000);
}

// Shared paste state — SelectTool reads this to place on click
export const pasteState: {
  active: boolean;
  objects: ObjectType[];
} = { active: false, objects: [] };

export function useKeyboardShortcuts() {
  useEffect(() => {
    let clipboard: ObjectType[] = [];

    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const state = useEditorStore.getState();

      // Undo/Redo — check first, before anything else
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        // Try topology undo first (imperative engine), then store undo
        const graph = getGraph();
        const renderer = getRenderer();
        if (graph && graph.canUndo()) {
          graph.undo();
          renderer?.markDirty();
        } else {
          state.undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const graph = getGraph();
        const renderer = getRenderer();
        if (graph && graph.canRedo()) {
          graph.redo();
          renderer?.markDirty();
        } else {
          state.redo();
        }
        return;
      }

      // Select All
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const sel = getSelectTool();
        if (sel) { sel.selectAll(); state.setTool(TOOLS.SELECT); }
        state.selectAll();
        return;
      }

      // Copy (Ctrl+C)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !e.shiftKey) {
        e.preventDefault();
        clipboard = state.scene.objects
          .filter((o) => state.selectedIds.includes(o.id))
          .map((o) => JSON.parse(JSON.stringify(o)));
        return;
      }

      // Paste (Ctrl+V)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !e.shiftKey) {
        if (clipboard.length === 0) return;
        e.preventDefault();
        pasteState.active = true;
        pasteState.objects = clipboard.map((o) => JSON.parse(JSON.stringify(o)));
        state.setTool(TOOLS.SELECT);
        return;
      }

      // Group (Ctrl+G)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g' && !e.shiftKey) {
        e.preventDefault();
        if (state.selectedIds.length >= 2) state.groupObjects([...state.selectedIds]);
        return;
      }

      // Ungroup (Ctrl+Shift+G)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        const grp = state.scene.objects.find((o) => o.id === state.selectedIds[0] && o.type === 'group');
        if (grp) state.ungroupObjects(grp.id);
        return;
      }

      // Tool shortcuts (no modifier)
      if (!e.ctrlKey && !e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'v': state.setTool(TOOLS.SELECT); break;
          case 'g': state.setTool(TOOLS.MOVE); break;
          case 'r': state.setTool(TOOLS.ROTATE); break;
          case 'h': state.setTool(TOOLS.PAN); break;
          case 'w': state.setTool(TOOLS.WALL); break;
          case 't': state.setTool(TOOLS.TRIM); break;
          case 'n': state.setTool(TOOLS.SIMPLELINE); break;
          case 'l': state.setTool(TOOLS.LINE); break;
          case 'a': state.setTool(TOOLS.ARC); break;
          case 'c': state.setTool(TOOLS.CIRCLE); break;
          case 'b': state.setTool(TOOLS.RECTANGLE); break;
          case 'e': state.setTool(TOOLS.EXTRUDE); break;
          case 'j': state.setTool(TOOLS.JOIN); break;
          case 'x': state.setTool(TOOLS.CUT); break;
          case 'f': state.setTool(TOOLS.FLOOR); break;
          case 'o': state.setTool(TOOLS.OBJECT); break;
          case 'm': state.setTool(TOOLS.MEASURE); break;
          case 'p': state.setTool(TOOLS.FACE); break;
          case 's': state.setTool(TOOLS.CREATESHAPE); break;
          case 'd': state.setTool(TOOLS.DOOR); break;
          case 'i': state.setTool(TOOLS.WINDOW); break;
          case 'q': state.setTool(TOOLS.ROOM); break;
          case 'k': state.setTool(TOOLS.VERTEX); break;
          case 'u': state.setTool(TOOLS.OFFSET); break;
          case 'z': state.setTool(TOOLS.PUSHPULL); break;
          case 'y': state.setTool(TOOLS.EXTEND); break;
          case 'escape': state.setTool(TOOLS.SELECT); break;
        }
      }

      // Delete all selected
      if (e.key === 'Delete' && state.selectedIds.length > 0) {
        for (const id of [...state.selectedIds]) state.deleteObject(id);
        return;
      }

      // Make Solid (Shift+S)
      if (!e.ctrlKey && !e.metaKey && e.shiftKey && e.key === 'S') {
        e.preventDefault();
        const status = queryGeometryStatus();
        if (!status || status.edges === 0) {
          showToast('No geometry to solidify');
          return;
        }
        if (!status.isManifold) {
          showToast(`\u2717 Not solid \u2014 ${status.nakedEdges} naked edge(s), ${status.faces} face(s) detected. Close all loops.`);
          return;
        }
        const solid = makeSolid();
        if (solid) {
          showToast(`\u2713 Solid \u2014 volume: ${solid.volume.toFixed(2)}, faces: ${solid.faceCount}, edges: ${solid.edgeCount}`);
        }
        return;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []); // No dependencies — uses getState() for fresh values
}

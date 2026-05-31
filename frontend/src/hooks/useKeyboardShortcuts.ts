'use client';

import { useEffect } from 'react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { v4 as uuid } from 'uuid';
import type { ObjectType } from '@/types';

// Shared paste state — SelectTool reads this to place on click
export const pasteState: {
  active: boolean;
  objects: ObjectType[];
} = { active: false, objects: [] };

export function useKeyboardShortcuts() {
  const setTool = useEditorStore((s) => s.setTool);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const addObject = useEditorStore((s) => s.addObject);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const selectAll = useEditorStore((s) => s.selectAll);
  const selectMultiple = useEditorStore((s) => s.selectMultiple);
  const objects = useEditorStore((s) => s.scene.objects);

  useEffect(() => {
    let clipboard: ObjectType[] = [];
    let pasteMode = false;

    function handleKeyDown(e: KeyboardEvent) {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;

      // Tool shortcuts
      if (!e.ctrlKey && !e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'v': setTool(TOOLS.SELECT); break;
          case 'g': setTool(TOOLS.MOVE); break;
          case 'r': setTool(TOOLS.ROTATE); break;
          case 'h': setTool(TOOLS.PAN); break;
          case 'w': setTool(TOOLS.WALL); break;
          case 't': setTool(TOOLS.TRIM); break;
          case 'n': setTool(TOOLS.SIMPLELINE); break;
          case 'l': setTool(TOOLS.LINE); break;
          case 'a': setTool(TOOLS.ARC); break;
          case 'c': setTool(TOOLS.CIRCLE); break;
          case 'b': setTool(TOOLS.RECTANGLE); break;
          case 'e': setTool(TOOLS.EXTRUDE); break;
          case 'j': setTool(TOOLS.JOIN); break;
          case 'x': setTool(TOOLS.CUT); break;
          case 'f': setTool(TOOLS.FLOOR); break;
          case 'o': setTool(TOOLS.OBJECT); break;
          case 'm': setTool(TOOLS.MEASURE); break;
          case 'p': setTool(TOOLS.FACE); break;
          case 's': setTool(TOOLS.CREATESHAPE); break;
          case 'd': setTool(TOOLS.DOOR); break;
          case 'i': setTool(TOOLS.WINDOW); break;
          case 'q': setTool(TOOLS.ROOM); break;
          case 'k': setTool(TOOLS.COPY); break;
          case 'u': setTool(TOOLS.OFFSET); break;
          case 'z': setTool(TOOLS.PUSHPULL); break;
          case 'y': setTool(TOOLS.EXTEND); break;
          case 'escape': setTool(TOOLS.SELECT); break;
        }
      }

      // Delete all selected
      if (e.key === 'Delete' && selectedIds.length > 0) {
        for (const id of [...selectedIds]) deleteObject(id);
      }

      // Copy (Ctrl+C)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !e.shiftKey) {
        e.preventDefault();
        clipboard = objects.filter((o) => selectedIds.includes(o.id)).map((o) => JSON.parse(JSON.stringify(o)));
      }

      // Paste (Ctrl+V) — sets paste mode, next click places objects
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !e.shiftKey) {
        if (clipboard.length === 0) return;
        e.preventDefault();
        pasteState.active = true;
        pasteState.objects = clipboard.map((o) => JSON.parse(JSON.stringify(o)));
        setTool(TOOLS.SELECT);
      }

      // Undo/Redo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); redo(); }

      // Select All
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(); }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setTool, undo, redo, deleteObject, addObject, selectedIds, selectAll, selectMultiple, objects]);
}

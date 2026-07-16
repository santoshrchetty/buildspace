'use client';

import { useEffect } from 'react';
import { UIWorkspace } from '@/components/UIWorkspace';
import { Workspace } from '@/workspace';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useAutoSave } from '@/hooks/useAutoSave';
import { useEditorStore } from '@/store';
import { useMode } from '@/modes';
import { PreschoolWorkspace } from '@/modes/preschool';
import { createPortal } from 'react-dom';
import { useState, useRef } from 'react';

/**
 * CanvasPortal: Renders the R3F <Workspace /> inside the #cad-viewport-container
 * div that UIWorkspace provides. This keeps the canvas as a background layer
 * while UI floats above it.
 */
function CanvasPortal() {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    // Wait for UIWorkspace to mount and create the container div
    const el = document.getElementById('cad-viewport-container');
    if (el) setContainer(el);
  }, []);

  if (!container) return null;
  return createPortal(<Workspace />, container);
}

export default function Home() {
  useKeyboardShortcuts();
  const { saveNow } = useAutoSave();
  const { currentMode } = useMode();

  // Ctrl+S manual save
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveNow();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saveNow]);

  if (currentMode === 'preschool') {
    return (
      <div className="relative h-screen w-screen overflow-hidden">
        <Workspace />
        <PreschoolWorkspace />
      </div>
    );
  }

  return (
    <>
      <UIWorkspace />
      <CanvasPortal />
    </>
  );
}

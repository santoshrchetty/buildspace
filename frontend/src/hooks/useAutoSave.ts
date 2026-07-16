'use client';

import { useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/store';
import { updateProject } from '@/services/project.service';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 30_000; // 30 seconds

export function useAutoSave() {
  const isDirty = useEditorStore((s) => s.isDirty);
  const projectId = useEditorStore((s) => s.projectId);
  const projectName = useEditorStore((s) => s.projectName);
  const setDirty = useEditorStore((s) => s.setDirty);

  const [status, setStatus] = useState<SaveStatus>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Only auto-save if there's a project loaded in Supabase and changes exist
    if (!isDirty || !projectId) return;

    // Clear any pending timer
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(async () => {
      setStatus('saving');
      try {
        const scene = useEditorStore.getState().getSceneData();
        await updateProject(projectId, { name: projectName, scene_data: scene });
        setDirty(false);
        setStatus('saved');
        // Reset to idle after 2s
        setTimeout(() => setStatus('idle'), 2000);
      } catch {
        setStatus('error');
        setTimeout(() => setStatus('idle'), 4000);
      }
    }, DEBOUNCE_MS);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isDirty, projectId]);

  // Manual save (called on Ctrl+S or Save button)
  async function saveNow() {
    if (!projectId) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus('saving');
    try {
      const scene = useEditorStore.getState().getSceneData();
      await updateProject(projectId, { name: projectName, scene_data: scene });
      setDirty(false);
      setStatus('saved');
      setTimeout(() => setStatus('idle'), 2000);
    } catch {
      setStatus('error');
      setTimeout(() => setStatus('idle'), 4000);
    }
  }

  return { status, saveNow };
}

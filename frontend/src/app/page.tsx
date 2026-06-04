'use client';

import { Workspace } from '@/workspace';
import { Toolbar } from '@/components/Toolbar';
import { SecondaryToolbar } from '@/components/SecondaryToolbar';
import { ViewControls } from '@/components/ViewControls';
import { DimensionPanel } from '@/components/DimensionPanel';
import { ToolOptions } from '@/components/ToolOptions';
import { TouchActions } from '@/components/TouchActions';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useEditorStore } from '@/store';
import { buildShareableHTML } from '@/utils/shareableHTML';
import { ModeSwitcher } from '@/modes/components/ModeSwitcher';
import { useMode } from '@/modes';
import { PreschoolWorkspace } from '@/modes/preschool';
import { useState } from 'react';
import { PanelRight, X } from 'lucide-react';

export default function Home() {
  useKeyboardShortcuts();
  const { config, currentMode } = useMode();
  const [rightPanelOpen, setRightPanelOpen] = useState(false);

  function captureScreenshot() {
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `buildspace-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  function exportShareableHTML() {
    const scene = useEditorStore.getState().getSceneData();
    const html = buildShareableHTML(scene);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buildspace-creation-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="relative h-screen w-screen bg-[#1a1a1a] overflow-hidden">

      {/* ── Top bar ─────────────────────────────────────────── */}
      <div className="absolute top-0 left-0 right-0 h-11 bg-[#1e1e1e] border-b border-[#2e2e2e] flex items-center justify-between px-3 z-50">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0">
            <span className="text-white text-[10px] font-black">B</span>
          </div>
          <span className="text-white text-sm font-semibold tracking-tight hidden sm:block">Buildspace</span>
        </div>

        {/* Mode Switcher — center */}
        <div className="absolute left-1/2 -translate-x-1/2">
          <ModeSwitcher />
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              const scene = useEditorStore.getState().getSceneData();
              const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `buildspace-${Date.now()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="px-2.5 py-1 text-xs text-[#aaa] hover:text-white hover:bg-[#2a2a2a] rounded transition-colors hidden sm:block"
          >Save</button>
          <button
            onClick={captureScreenshot}
            className="px-2.5 py-1 text-xs text-[#aaa] hover:text-white hover:bg-[#2a2a2a] rounded transition-colors hidden sm:block"
          >📸</button>
          <button
            onClick={exportShareableHTML}
            className="px-2.5 py-1 text-xs bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors font-medium"
          >Share</button>
          {/* Right panel toggle — tablet/mobile */}
          <button
            onClick={() => setRightPanelOpen(o => !o)}
            className="xl:hidden w-9 h-9 flex items-center justify-center text-[#666] hover:text-white hover:bg-[#2a2a2a] rounded transition-colors"
          >
            {rightPanelOpen ? <X size={16} /> : <PanelRight size={16} />}
          </button>
        </div>
      </div>

      {/* ── Left toolbar — desktop/tablet sidebar, mobile bottom ── */}
      {currentMode !== 'preschool' && <SecondaryToolbar />}

      {/* ── Right panel — always visible on xl, slide-in on smaller ── */}
      {currentMode !== 'preschool' && (
      <div className={`
        absolute top-[75px] right-0 bottom-0 w-[200px] bg-[#1e1e1e] border-l border-[#2e2e2e]
        flex flex-col z-40 transition-transform duration-200
        xl:translate-x-0
        ${rightPanelOpen ? 'translate-x-0' : 'translate-x-full xl:translate-x-0'}
      `}>
        <ViewControls />
        {config.ui.showProperties && <DimensionPanel />}
        {config.ui.showDimensions && <ToolOptions />}
      </div>
      )}

      {/* ── Overlay for right panel on mobile ── */}
      {currentMode !== 'preschool' && rightPanelOpen && (
        <div
          className="xl:hidden absolute inset-0 z-30 bg-black/40"
          onClick={() => setRightPanelOpen(false)}
        />
      )}

      {/* ── Touch action bar ── */}
      {currentMode !== 'preschool' && <TouchActions />}

      {/* ── Viewport ── */}
      <div className={`
        absolute top-11
        ${currentMode === 'preschool' ? 'left-0 right-0 bottom-0' : 'top-[75px] left-0 sm:left-[52px] right-0 xl:right-[200px] bottom-16 sm:bottom-0'}
      `}>
        <Workspace />
      </div>

      {/* ── Preschool overlay UI ── */}
      {currentMode === 'preschool' && <PreschoolWorkspace />}

    </div>
  );
}

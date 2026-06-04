'use client';

import { Check, X, CornerDownRight } from 'lucide-react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';

/**
 * Bottom action bar for touch/tablet — replaces keyboard shortcuts.
 * Only shows on touch devices or when a drawing tool is active.
 */
export function TouchActions() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);

  function dispatch(action: string) {
    window.dispatchEvent(new CustomEvent('touch-action', { detail: action }));
  }

  const showFinish = [TOOLS.LINE, TOOLS.SIMPLELINE, TOOLS.FLOOR].includes(activeTool as any);
  const showCancel = activeTool !== TOOLS.SELECT && activeTool !== TOOLS.PAN;
  const showPerp = [TOOLS.SIMPLELINE, TOOLS.LINE, TOOLS.WALL].includes(activeTool as any);

  // Only render if there's something contextual to show
  if (!showFinish && !showCancel && !showPerp) return null;

  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex gap-1.5 bg-[#1e1e1e] border border-[#2e2e2e] rounded-xl shadow-2xl px-3 py-2">
      {showFinish && (
        <TouchBtn icon={Check} label="Done" onClick={() => dispatch('finish')} accent />
      )}
      {showPerp && (
        <TouchBtn icon={CornerDownRight} label="Perp" onClick={() => dispatch('toggle-perpendicular')} />
      )}
      {showCancel && (
        <TouchBtn icon={X} label="Cancel" onClick={() => setTool(TOOLS.SELECT)} />
      )}
    </div>
  );
}

function TouchBtn({ icon: Icon, label, onClick, accent }: {
  icon: any;
  label: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-lg min-w-[48px] min-h-[44px] justify-center transition-colors ${
        accent
          ? 'text-green-400 active:bg-green-900/30'
          : 'text-[#aaa] active:bg-[#2a2a2a]'
      }`}
    >
      <Icon size={20} />
      <span className="text-[9px] font-medium">{label}</span>
    </button>
  );
}

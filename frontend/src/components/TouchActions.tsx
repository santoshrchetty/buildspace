'use client';

import { Check, X, CornerDownRight, Undo2, Redo2, Trash2 } from 'lucide-react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';

/**
 * Bottom action bar for touch/tablet — replaces keyboard shortcuts.
 * Shows contextual buttons based on active tool.
 */
export function TouchActions() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectedId = useEditorStore((s) => s.selectedId);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const setTool = useEditorStore((s) => s.setTool);

  // Dispatch custom events that tools listen to
  function dispatch(action: string) {
    window.dispatchEvent(new CustomEvent('touch-action', { detail: action }));
  }

  const showFinish = [TOOLS.LINE, TOOLS.SIMPLELINE, TOOLS.FLOOR].includes(activeTool as any);
  const showCancel = activeTool !== TOOLS.SELECT && activeTool !== TOOLS.PAN;

  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex gap-2 bg-white/95 backdrop-blur border border-gray-200 rounded-xl shadow-lg px-3 py-2">
      {/* Contextual actions */}
      {showFinish && (
        <TouchBtn icon={Check} label="Done" onClick={() => dispatch('finish')} accent />
      )}
      {showCancel && (
        <TouchBtn icon={X} label="Cancel" onClick={() => dispatch('cancel')} />
      )}

      {/* Perpendicular toggle for line tools */}
      {(activeTool === TOOLS.SIMPLELINE || activeTool === TOOLS.LINE || activeTool === TOOLS.WALL) && (
        <TouchBtn icon={CornerDownRight} label="Perp" onClick={() => dispatch('toggle-perpendicular')} />
      )}

      {/* Back to select */}
      {activeTool !== TOOLS.SELECT && (
        <TouchBtn icon={X} label="Exit" onClick={() => setTool(TOOLS.SELECT)} />
      )}
    </div>
  );
}

function TouchBtn({ icon: Icon, label, onClick, accent, danger }: {
  icon: any;
  label: string;
  onClick: () => void;
  accent?: boolean;
  danger?: boolean;
}) {
  let cls = 'text-gray-600 active:bg-gray-100';
  if (accent) cls = 'text-green-600 active:bg-green-50';
  if (danger) cls = 'text-red-500 active:bg-red-50';

  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 px-3 py-2 rounded-lg min-w-[48px] min-h-[48px] justify-center ${cls}`}
    >
      <Icon size={20} />
      <span className="text-[9px] font-medium">{label}</span>
    </button>
  );
}

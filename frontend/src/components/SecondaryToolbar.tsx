'use client';

import { useState } from 'react';
import {
  Undo2, Redo2, Trash2, MousePointer2, Move, RotateCw, Hand,
  Minus, Pencil, Spline, Circle, RectangleHorizontal, ArrowUpFromLine,
  Box, Ruler, Scissors, Merge, Split, Copy, Square, ScanLine, Shapes,
  DoorOpen, PanelTop, Home, GitBranchPlus, Grab, MoveRight, Slice,
  PanelLeftOpen, ImagePlus, CookingPot, ChevronDown,
} from 'lucide-react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { useMode, ToolGuard } from '@/modes';
import { useUndoRedo } from '@/hooks/useUndoRedo';
import type { ToolType } from '@/constants/toolbar';
import type { LucideIcon } from 'lucide-react';

interface ToolDef {
  id: ToolType;
  icon: LucideIcon;
  label: string;
}

interface ToolGroup {
  label: string;
  icon: LucideIcon;
  tools: ToolDef[];
}

const toolGroups: ToolGroup[] = [
  {
    label: 'Select',
    icon: MousePointer2,
    tools: [
      { id: TOOLS.SELECT, icon: MousePointer2, label: 'Select' },
      { id: TOOLS.MOVE, icon: Move, label: 'Move' },
      { id: TOOLS.ROTATE, icon: RotateCw, label: 'Rotate' },
      { id: TOOLS.PAN, icon: Hand, label: 'Pan' },
      { id: TOOLS.COPY, icon: Copy, label: 'Copy' },
    ],
  },
  {
    label: 'Draw',
    icon: Pencil,
    tools: [
      { id: TOOLS.WALL, icon: Minus, label: 'Wall' },
      { id: TOOLS.SIMPLELINE, icon: Minus, label: '2-Line' },
      { id: TOOLS.LINE, icon: Pencil, label: 'Polyline' },
      { id: TOOLS.ARC, icon: Spline, label: 'Arc' },
      { id: TOOLS.CIRCLE, icon: Circle, label: 'Circle' },
      { id: TOOLS.RECTANGLE, icon: RectangleHorizontal, label: 'Rectangle' },
      { id: TOOLS.FLOOR, icon: Square, label: 'Floor' },
    ],
  },
  {
    label: 'Modify',
    icon: ArrowUpFromLine,
    tools: [
      { id: TOOLS.EXTRUDE, icon: ArrowUpFromLine, label: 'Extrude' },
      { id: TOOLS.PUSHPULL, icon: Grab, label: 'Pull' },
      { id: TOOLS.PUSH, icon: Grab, label: 'Push' },
      { id: TOOLS.TRIM, icon: Scissors, label: 'Trim' },
      { id: TOOLS.EXTEND, icon: MoveRight, label: 'Extend' },
      { id: TOOLS.OFFSET, icon: GitBranchPlus, label: 'Offset' },
      { id: TOOLS.WALLTRIM, icon: Slice, label: 'Wall Trim' },
    ],
  },
  {
    label: 'Boolean',
    icon: Merge,
    tools: [
      { id: TOOLS.JOIN, icon: Merge, label: 'Join' },
      { id: TOOLS.CUT, icon: Split, label: 'Cut' },
      { id: TOOLS.FACE, icon: ScanLine, label: 'Face' },
      { id: TOOLS.CREATESHAPE, icon: Shapes, label: 'Shape' },
      { id: TOOLS.FACEJOIN, icon: Merge, label: 'Face Join' },
      { id: TOOLS.FILLET, icon: Spline, label: 'Fillet' },
      { id: TOOLS.CHAMFER, icon: Minus, label: 'Chamfer' },
    ],
  },
  {
    label: 'Build',
    icon: Home,
    tools: [
      { id: TOOLS.ROOM, icon: Home, label: 'Room' },
      { id: TOOLS.DOOR, icon: DoorOpen, label: 'Door' },
      { id: TOOLS.WINDOW, icon: PanelTop, label: 'Window' },
      { id: TOOLS.SLIDINGDOOR, icon: PanelLeftOpen, label: 'Sliding Door' },
      { id: TOOLS.KITCHEN, icon: CookingPot, label: 'Kitchen' },
      { id: TOOLS.OBJECT, icon: Box, label: 'Object' },
    ],
  },
  {
    label: 'Tools',
    icon: Ruler,
    tools: [
      { id: TOOLS.MEASURE, icon: Ruler, label: 'Measure' },
      { id: TOOLS.IMPORTIMAGE, icon: ImagePlus, label: 'Import Image' },
    ],
  },
];

export function SecondaryToolbar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);
  const { canUndo, canRedo, undo, redo } = useUndoRedo();
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const selectedId = useEditorStore((s) => s.selectedId);
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  return (
    <div className="absolute top-11 left-0 right-0 h-8 bg-[#ebebeb] border-b border-[#d0d0d0] flex items-center px-2 gap-0.5 z-40 shadow-sm">
      {/* Undo / Redo / Delete */}
      <SecBtn icon={Undo2} label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
      <SecBtn icon={Redo2} label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo} />
      <SecBtn icon={Trash2} label="Delete" onClick={() => selectedId && deleteObject(selectedId)} disabled={!selectedId} />
      <div className="w-px h-4 bg-[#c8c8c8] mx-1 shrink-0" />

      {/* Tool groups */}
      {toolGroups.map((group) => {
        const activeInGroup = group.tools.some(t => t.id === activeTool);
        const ActiveIcon = group.tools.find(t => t.id === activeTool)?.icon || group.icon;
        return (
          <div key={group.label} className="relative">
            <button
              onClick={() => setOpenGroup(openGroup === group.label ? null : group.label)}
              className={`h-6 px-1.5 flex items-center gap-0.5 rounded text-[10px] transition-all ${
                activeInGroup
                  ? 'bg-blue-600 text-white'
                  : 'text-[#444] hover:bg-[#ddd] hover:text-[#111]'
              }`}
            >
              <ActiveIcon size={12} strokeWidth={activeInGroup ? 2.5 : 1.8} />
              <span className="hidden md:inline">{group.label}</span>
              <ChevronDown size={8} className="opacity-50" />
            </button>

            {/* Dropdown */}
            {openGroup === group.label && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setOpenGroup(null)} />
                <div className="absolute top-full left-0 mt-1 bg-white border border-[#d0d0d0] rounded-lg shadow-xl z-50 py-1 min-w-[140px]">
                  {group.tools.map((tool) => {
                    const Icon = tool.icon;
                    const isActive = activeTool === tool.id;
                    return (
                      <ToolGuard key={tool.id} toolId={tool.id}>
                        <button
                          onClick={() => { setTool(tool.id); setOpenGroup(null); }}
                          className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs transition-all ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : 'text-[#333] hover:bg-[#f0f0f0] hover:text-[#111]'
                          }`}
                        >
                          <Icon size={13} />
                          <span>{tool.label}</span>
                        </button>
                      </ToolGuard>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SecBtn({ icon: Icon, label, onClick, disabled }: {
  icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean;
}) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`h-6 w-6 flex items-center justify-center rounded transition-all ${
          disabled ? 'text-[#bbb] cursor-not-allowed' : 'text-[#555] hover:bg-[#ddd] hover:text-[#111]'
        }`}
      >
        <Icon size={12} />
      </button>
      <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 px-2 py-0.5 bg-white border border-[#d0d0d0] text-[#222] text-[10px] rounded shadow-md whitespace-nowrap pointer-events-none z-50 opacity-0 group-hover:opacity-100 transition-opacity">
        {label}
      </div>
    </div>
  );
}

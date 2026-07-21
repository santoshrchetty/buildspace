'use client';

import { useState } from 'react';
import {
  MousePointer2,
  Move,
  RotateCw,
  Hand,
  Minus,
  Scissors,
  Pencil,
  Spline,
  Circle,
  RectangleHorizontal,
  ArrowUpFromLine,
  Merge,
  Split,
  Square,
  Box,
  Ruler,
  Undo2,
  Redo2,
  Trash2,
  X,
  ScanLine,
  Shapes,
  DoorOpen,
  PanelTop,
  Home,
  Copy,
  GitBranchPlus,
  Grab,
  MoveRight,
  Slice,
  PanelLeftOpen,
  ImagePlus,
  CookingPot,
  Crosshair,
} from 'lucide-react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { ToolGuard, useMode } from '@/modes';
import { useUndoRedo } from '@/hooks/useUndoRedo';
import type { ToolType } from '@/constants/toolbar';
import type { LucideIcon } from 'lucide-react';

interface ToolDef {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: LucideIcon;
  description: string;
}

const toolButtons: ToolDef[] = [
  { id: TOOLS.SELECT, label: 'Select', shortcut: 'V', icon: MousePointer2, description: 'Select and inspect objects' },
  { id: TOOLS.MOVE, label: 'Move', shortcut: 'G', icon: Move, description: 'Move objects along axes' },
  { id: TOOLS.ROTATE, label: 'Rotate', shortcut: 'R', icon: RotateCw, description: 'Rotate selected object' },
  { id: TOOLS.PAN, label: 'Pan', shortcut: 'H', icon: Hand, description: 'Pan the viewport' },
  { id: TOOLS.WALL, label: 'Wall', shortcut: 'W', icon: Minus, description: 'Draw walls (perpendicular)' },
  { id: TOOLS.TRIM, label: 'Trim', shortcut: 'T', icon: Scissors, description: 'Trim at intersections' },
  { id: TOOLS.SIMPLELINE, label: '2-Line', shortcut: 'N', icon: Minus, description: 'Draw a simple 2-point line' },
  { id: TOOLS.LINE, label: 'Poly', shortcut: 'L', icon: Pencil, description: 'Draw polyline/polygon' },
  { id: TOOLS.ARC, label: 'Arc', shortcut: 'A', icon: Spline, description: 'Draw arc (center, start, end)' },
  { id: TOOLS.CIRCLE, label: 'Circle', shortcut: 'C', icon: Circle, description: 'Draw circle' },
  { id: TOOLS.RECTANGLE, label: 'Rect', shortcut: 'B', icon: RectangleHorizontal, description: 'Draw rectangle' },
  { id: TOOLS.EXTRUDE, label: 'Extrude', shortcut: 'E', icon: ArrowUpFromLine, description: 'Extrude profile into 3D' },
  { id: TOOLS.JOIN, label: 'Join', shortcut: 'J', icon: Merge, description: 'Union two objects' },
  { id: TOOLS.CUT, label: 'Cut', shortcut: 'X', icon: Split, description: 'Subtract object from another' },
  { id: TOOLS.FLOOR, label: 'Floor', shortcut: 'F', icon: Square, description: 'Draw floor area' },
  { id: TOOLS.OBJECT, label: 'Object', shortcut: 'O', icon: Box, description: 'Place primitive object' },
  { id: TOOLS.MEASURE, label: 'Measure', shortcut: 'M', icon: Ruler, description: 'Measure distances' },
  { id: TOOLS.FACE, label: 'Face', shortcut: 'P', icon: ScanLine, description: 'Create face from closed region' },
  { id: TOOLS.CREATESHAPE, label: 'Shape', shortcut: 'S', icon: Shapes, description: 'Pick edges to form a closed shape' },
  { id: TOOLS.DOOR, label: 'Door', shortcut: 'D', icon: DoorOpen, description: 'Place door on wall' },
  { id: TOOLS.WINDOW, label: 'Window', shortcut: 'I', icon: PanelTop, description: 'Place window on wall' },
  { id: TOOLS.ROOM, label: 'Room', shortcut: 'Q', icon: Home, description: 'Draw complete room (walls + floor)' },
  { id: TOOLS.COPY, label: 'Copy', shortcut: '9', icon: Copy, description: 'Duplicate object (1-9 for array)' },
  { id: TOOLS.VERTEX, label: 'Vertex', shortcut: 'K', icon: Crosshair, description: 'Edit individual vertices' },
  { id: TOOLS.OFFSET, label: 'Offset', shortcut: 'U', icon: GitBranchPlus, description: 'Create parallel offset' },
  { id: TOOLS.PUSHPULL, label: 'Pull', shortcut: 'Z', icon: Grab, description: 'Pull face outward to extrude' },
  { id: TOOLS.PUSH, label: 'Push', shortcut: '8', icon: Grab, description: 'Push face inward to cut pocket' },
  { id: TOOLS.EXTEND, label: 'Extend', shortcut: 'Y', icon: MoveRight, description: 'Extend line to boundary' },
  { id: TOOLS.WALLTRIM, label: 'WTrim', shortcut: '1', icon: Slice, description: 'Trim/split wall at intersections' },
  { id: TOOLS.SLIDINGDOOR, label: 'Slide', shortcut: '2', icon: PanelLeftOpen, description: 'Place sliding door on wall' },
  { id: TOOLS.IMPORTIMAGE, label: 'Image', shortcut: '3', icon: ImagePlus, description: 'Import floor plan image as reference' },
  { id: TOOLS.KITCHEN, label: 'Kitchen', shortcut: '4', icon: CookingPot, description: 'Place kitchen cabinets & granite' },
  { id: TOOLS.FACEJOIN, label: 'FJoin', shortcut: '5', icon: Merge, description: 'Join two coplanar faces into one' },
  { id: TOOLS.FILLET, label: 'Fillet', shortcut: '6', icon: Spline, description: 'Round a corner with arc radius' },
  { id: TOOLS.CHAMFER, label: 'Chamfer', shortcut: '7', icon: Minus, description: 'Cut a corner at 45°' },
];

export function Toolbar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);
  const { canUndo, canRedo, undo, redo } = useUndoRedo();
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const selectedId = useEditorStore((s) => s.selectedId);
  const { config } = useMode();

  return (
    <>
      {/* ── Desktop/Tablet: vertical left sidebar ── */}
      <div className="hidden sm:flex absolute top-[75px] left-0 bottom-0 w-[52px] bg-[#f5f5f5] border-r border-[#d0d0d0] flex-col items-center py-2 gap-0.5 z-10 overflow-y-auto overflow-x-hidden shadow-sm">
        {config.ui.showHistory && (
          <>
            <ToolBtn icon={Undo2} tip="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
            <ToolBtn icon={Redo2} tip="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo} />
            <ToolBtn icon={Trash2} tip="Delete" onClick={() => selectedId && deleteObject(selectedId)} danger disabled={!selectedId} />
            <Divider />
          </>
        )}
        {toolButtons.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <ToolGuard key={tool.id} toolId={tool.id}>
              <div className="relative group w-full flex justify-center">
                <button
                  onClick={() => setTool(tool.id)}
                  className={`w-10 h-10 flex items-center justify-center rounded transition-all ${isActive
                      ? 'bg-blue-600 text-white shadow shadow-blue-200'
                      : 'text-[#444] hover:bg-[#e0e0e0] hover:text-[#111]'
                    }`}
                >
                  <Icon size={18} strokeWidth={isActive ? 2.5 : 1.8} />
                </button>
                {config.ui.tooltips !== 'never' && (
                  <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1.5 bg-white border border-[#d0d0d0] text-[#222] text-xs rounded shadow-lg whitespace-nowrap pointer-events-none z-50 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="font-medium text-[#222]">{tool.label}</div>
                    <div className="text-[#888] text-[10px]">{tool.description}</div>
                    <div className="text-[#aaa] text-[10px] mt-0.5">Key: {tool.shortcut}</div>
                  </div>
                )}
              </div>
            </ToolGuard>
          );
        })}
      </div>

      {/* ── Mobile: horizontal bottom toolbar ── */}
      <div className="sm:hidden absolute bottom-0 left-0 right-0 h-16 bg-[#f5f5f5] border-t border-[#d0d0d0] flex items-center z-20 overflow-x-auto overflow-y-hidden px-2 gap-1 safe-bottom">
        {config.ui.showHistory && (
          <>
            <MobileToolBtn icon={Undo2} label="Undo" active={false} onClick={undo} disabled={!canUndo} />
            <MobileToolBtn icon={Redo2} label="Redo" active={false} onClick={redo} disabled={!canRedo} />
            <MobileToolBtn icon={Trash2} label="Del" active={false} onClick={() => selectedId && deleteObject(selectedId)} danger disabled={!selectedId} />
            <div className="w-px h-8 bg-[#2e2e2e] mx-1 shrink-0" />
          </>
        )}
        {toolButtons.map((tool) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <ToolGuard key={tool.id} toolId={tool.id}>
              <MobileToolBtn icon={Icon} label={tool.label} active={isActive} onClick={() => setTool(tool.id)} />
            </ToolGuard>
          );
        })}
      </div>


    </>
  );
}

function Divider() {
  return <div className="w-7 h-px bg-[#d0d0d0] my-1 shrink-0" />;
}

function ToolBtn({ icon: Icon, tip, onClick, danger, disabled }: {
  icon: LucideIcon; tip: string; onClick: () => void; danger?: boolean; disabled?: boolean;
}) {
  return (
    <div className="relative group w-full flex justify-center">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`w-9 h-9 flex items-center justify-center rounded transition-all ${disabled ? 'text-[#bbb] cursor-not-allowed'
            : danger ? 'text-[#555] hover:text-red-500 hover:bg-[#e8e8e8]'
              : 'text-[#444] hover:bg-[#e0e0e0] hover:text-[#111]'
          }`}
      >
        <Icon size={15} />
      </button>
      <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 bg-white border border-[#d0d0d0] text-[#222] text-xs rounded shadow-lg whitespace-nowrap pointer-events-none z-50 opacity-0 group-hover:opacity-100 transition-opacity">
        {tip}
      </div>
    </div>
  );
}

function MobileToolBtn({ icon: Icon, label, active, onClick, danger, disabled }: {
  icon: LucideIcon; label: string; active: boolean; onClick: () => void; danger?: boolean; disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 w-11 h-11 flex flex-col items-center justify-center gap-0.5 rounded-lg transition-all ${
        disabled ? 'text-[#bbb] cursor-not-allowed'
          : active ? 'bg-blue-600 text-white'
          : danger ? 'text-[#666] active:text-red-500 active:bg-[#e0e0e0]'
          : 'text-[#444] active:text-[#111] active:bg-[#e0e0e0]'
      }`}
    >
      <Icon size={18} strokeWidth={active ? 2.5 : 1.8} />
      <span className="text-[8px] leading-none">{label}</span>
    </button>
  );
}

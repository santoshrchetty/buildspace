'use client';

/**
 * UIWorkspace: Production workspace layout for the CAD application.
 *
 * 5 zones:
 * 1. Main Viewport (background canvas — pointer events pass through to Viewport.ts)
 * 2. Left Sidebar (floating tool bar)
 * 3. Right Sidebar (collapsible inspector tray with tabs)
 * 4. Bottom Status Bar (contextual help + VCB dimension input)
 * 5. Top Header (project actions, save/load, undo/redo, dirty indicator)
 *
 * Rules:
 * - UI reads/writes ONLY to Zustand (cold path)
 * - No layout mutations inside the canvas render loop
 * - VCB input dispatches string to store action for engine interception
 */

import { useState, useRef, useCallback, useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  MousePointer2, Pencil, Grab, Hand, Eraser,
  Undo2, Redo2, Save, FolderOpen, PanelRight, X,
  Box, Eye, Rotate3D, ArrowDown, ArrowLeft, ArrowRight,
  Layers, Square, Circle, Minus, ChevronDown,
  Move, RotateCw, Ruler, Paintbrush, Scissors,
  RectangleHorizontal, Spline, Orbit, MoveHorizontal,
} from 'lucide-react';

// SketchUp-style "Select by Window" icon — dashed rect + arrow pointer
function SelectWindowIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="2" y="5" width="11" height="9" rx="0.5"
        strokeDasharray="2.5 1.5" strokeLinecap="round" />
      <path d="M10 11 L15 16" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13.5 16 L15 16 L15 13.5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { useUndoRedo } from '@/hooks/useUndoRedo';
import { getSelectTool } from '@/engine/CADEngine';
import type { ToolType } from '@/constants/toolbar';
import type { ViewPreset, ObjectType, MaterialDef } from '@/types';
import type { LucideIcon } from 'lucide-react';

// ─── VCB Dispatch Action (added to store externally or handled via event) ────

interface VCBDispatchEvent {
  type: 'vcb_input';
  value: string;
}

type VCBListener = (event: VCBDispatchEvent) => void;

const vcbListeners: Set<VCBListener> = new Set();

/** Subscribe to VCB input events from the UI. Called by engine tools. */
export function onVCBInput(listener: VCBListener): () => void {
  vcbListeners.add(listener);
  return () => { vcbListeners.delete(listener); };
}

function dispatchVCBInput(value: string): void {
  const event: VCBDispatchEvent = { type: 'vcb_input', value };
  vcbListeners.forEach((fn) => fn(event));
}

// ─── Tool Definitions ────────────────────────────────────────────────────────

interface ToolDef {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: LucideIcon | React.FC<{ size?: number }>;
}

// SketchUp-style tool groups — each group shows one "face" tool in the toolbar,
// clicking it opens a flyout with all tools in that group.
interface ToolGroup {
  label: string;
  tools: ToolDef[];
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    label: 'Navigation',
    tools: [
      { id: TOOLS.SELECT,       label: 'Select',           shortcut: 'V', icon: MousePointer2 },
      { id: TOOLS.SELECTWINDOW, label: 'Select by Window', shortcut: 'V', icon: SelectWindowIcon },
      { id: TOOLS.ORBIT,        label: 'Orbit',            shortcut: 'O', icon: Orbit },
      { id: TOOLS.PAN,          label: 'Pan',              shortcut: 'H', icon: Hand },
    ],
  },
  {
    label: 'Drawing',
    tools: [
      { id: TOOLS.SIMPLELINE, label: 'Line', shortcut: 'N', icon: Pencil },
      { id: TOOLS.RECTANGLE, label: 'Rectangle', shortcut: 'B', icon: RectangleHorizontal },
      { id: TOOLS.CIRCLE, label: 'Circle', shortcut: 'C', icon: Circle },
      { id: TOOLS.ARC, label: 'Arc', shortcut: 'A', icon: Spline },
    ],
  },
  {
    label: 'Modification',
    tools: [
      { id: TOOLS.MOVE,     label: 'Move',      shortcut: 'G', icon: Move },
      { id: TOOLS.ROTATE,   label: 'Rotate',    shortcut: 'R', icon: RotateCw },
      { id: TOOLS.PUSHPULL, label: 'Push/Pull', shortcut: 'Z', icon: Grab },
      { id: TOOLS.OFFSET,   label: 'Offset',    shortcut: 'O', icon: Square },
    ],
  },
  {
    label: 'Utility',
    tools: [
      { id: TOOLS.ERASE,   label: 'Eraser',       shortcut: 'E', icon: Eraser },
      { id: TOOLS.TRIM,    label: 'Trim',         shortcut: 'T', icon: Scissors },
      { id: TOOLS.MEASURE, label: 'Tape Measure', shortcut: 'M', icon: Ruler },
      { id: TOOLS.OBJECT,  label: 'Paint Bucket', shortcut: 'O', icon: Paintbrush },
    ],
  },
];

// ─── View Definitions ────────────────────────────────────────────────────────

interface ViewDef {
  id: ViewPreset;
  label: string;
  icon: LucideIcon;
}

const VIEW_PRESETS: ViewDef[] = [
  { id: 'perspective', label: '3D', icon: Rotate3D },
  { id: 'isometric', label: 'Iso', icon: Box },
  { id: 'top', label: 'Top', icon: ArrowDown },
  { id: 'front', label: 'Front', icon: Eye },
  { id: 'left', label: 'Left', icon: ArrowLeft },
  { id: 'right', label: 'Right', icon: ArrowRight },
];

// ─── Type Icons ──────────────────────────────────────────────────────────────

const OBJ_ICON: Record<string, LucideIcon> = {
  wall: Minus, floor: Square, box: Box, cylinder: Circle,
  sphere: Circle, profile: Layers, csg: Box, group: Layers,
};

// ─── Context Help Strings ────────────────────────────────────────────────────

const TOOL_HELP: Record<string, string> = {
  [TOOLS.SELECT]:       'Click to select edge/face. Shift+click multi-select. Double-click face for connected. Delete to erase.',
  [TOOLS.SELECTWINDOW]: 'Drag left→right to select enclosed geometry. Drag right→left to select crossing geometry.',
  [TOOLS.ERASE]:      'Click or drag over edges to erase. Dependent faces auto-removed.',
  [TOOLS.MOVE]:       'Select geometry first, then drag to move. Arrow keys to lock axis.',
  [TOOLS.SIMPLELINE]: 'Click to set start point, click again to draw line. Type length + Enter.',
  [TOOLS.LINE]:       'Click points to draw polyline. Close loop to create face.',
  [TOOLS.PUSHPULL]:   'Click a face, then drag to extrude along its normal.',
  [TOOLS.ORBIT]:      'Drag to orbit around the model. Scroll to zoom.',
  [TOOLS.PAN]:        'Drag to pan the view. Scroll to zoom.',
  [TOOLS.TRIM]:       'Click an edge segment to trim at intersections.',
  [TOOLS.WALL]:       'Click to place wall start, click again for end.',
  [TOOLS.RECTANGLE]:  'Click corner, drag to opposite corner.',
  [TOOLS.CIRCLE]:     'Click center, drag for radius.',
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════

export function UIWorkspace() {
  const [rightPanelOpen, setRightPanelOpen] = useState(false);

  return (
    <div className="h-screen w-screen overflow-hidden select-none bg-neutral-100 flex flex-col">
      {/* Zone 5: Top Header */}
      <TopHeader />

      {/* Main content area */}
      <div className="flex-1 relative min-h-0">
        {/* Zone 1: Viewport Canvas (background, full area) */}
        <div className="absolute inset-0 z-0">
          <div id="cad-viewport-container" className="w-full h-full" />
        </div>

        {/* Zone 2: Left Sidebar (floating toolbar) */}
        <LeftToolbar />

        {/* Zone 3: Right Sidebar (inspector tray) */}
        <RightInspector
          open={rightPanelOpen}
          onToggle={() => setRightPanelOpen((o) => !o)}
        />

        {/* Toggle button for right panel (visible when closed) */}
        {!rightPanelOpen && (
          <button
            onClick={() => setRightPanelOpen(true)}
            className="absolute top-3 right-3 z-20 w-8 h-8 flex items-center justify-center bg-white/90 backdrop-blur border border-neutral-200 rounded-lg shadow-sm hover:bg-white transition-colors"
          >
            <PanelRight size={14} className="text-neutral-600" />
          </button>
        )}
      </div>

      {/* Zone 4: Bottom Status Bar */}
      <BottomStatusBar />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ZONE 5: TOP HEADER — SketchUp-style menu bar
// ═══════════════════════════════════════════════════════════════════════════════

interface MenuItem {
  label: string;
  shortcut?: string;
  action?: () => void;
  disabled?: boolean;
  separator?: boolean;
}

interface MenuDef {
  label: string;
  items: MenuItem[];
}

function TopHeader() {
  const projectName = useEditorStore((s) => s.projectName);
  const isDirty = useEditorStore((s) => s.isDirty);
  const { canUndo, canRedo, undo, redo } = useUndoRedo();
  const setTool = useEditorStore((s) => s.setTool);
  const storeSelectAll = useEditorStore((s) => s.selectAll);
  const updateCamera = useEditorStore((s) => s.updateCamera);
  const updateSettings = useEditorStore((s) => s.updateSettings);

  function selectAll() {
    const sel = getSelectTool();
    if (sel) { sel.selectAll(); useEditorStore.getState().setTool('select'); }
    storeSelectAll();
  }

  const MENUS: MenuDef[] = [
    {
      label: 'File',
      items: [
        { label: 'New', shortcut: 'Ctrl+N' },
        { label: 'Open...', shortcut: 'Ctrl+O' },
        { separator: true, label: '' },
        { label: 'Save', shortcut: 'Ctrl+S' },
        { label: 'Save As...', shortcut: 'Ctrl+Shift+S' },
        { separator: true, label: '' },
        { label: 'Export 3D Model...' },
        { label: 'Export 2D Graphic...' },
      ],
    },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', action: undo, disabled: !canUndo },
        { label: 'Redo', shortcut: 'Ctrl+Shift+Z', action: redo, disabled: !canRedo },
        { separator: true, label: '' },
        { label: 'Select All', shortcut: 'Ctrl+A', action: selectAll },
        { label: 'Select None', shortcut: 'Ctrl+D' },
        { separator: true, label: '' },
        { label: 'Delete', shortcut: 'Del' },
        { label: 'Copy', shortcut: 'Ctrl+C' },
        { label: 'Paste', shortcut: 'Ctrl+V' },
      ],
    },
    {
      label: 'View',
      items: [
        { label: 'Perspective', action: () => updateCamera({ view: 'perspective', mode: 'perspective' }) },
        { label: 'Isometric', action: () => updateCamera({ view: 'isometric', mode: 'orthographic' }) },
        { separator: true, label: '' },
        { label: 'Top', action: () => updateCamera({ view: 'top', mode: 'orthographic' }) },
        { label: 'Front', action: () => updateCamera({ view: 'front', mode: 'orthographic' }) },
        { label: 'Left', action: () => updateCamera({ view: 'left', mode: 'orthographic' }) },
        { label: 'Right', action: () => updateCamera({ view: 'right', mode: 'orthographic' }) },
        { separator: true, label: '' },
        { label: 'Toggle Grid', action: () => updateSettings({ gridVisible: !useEditorStore.getState().scene.settings.gridVisible }) },
      ],
    },
    {
      label: 'Draw',
      items: [
        { label: 'Line', shortcut: 'N', action: () => setTool(TOOLS.SIMPLELINE) },
        { label: 'Rectangle', shortcut: 'B', action: () => setTool(TOOLS.RECTANGLE) },
        { label: 'Circle', shortcut: 'C', action: () => setTool(TOOLS.CIRCLE) },
        { label: 'Arc', shortcut: 'A', action: () => setTool(TOOLS.ARC) },
      ],
    },
    {
      label: 'Tools',
      items: [
        { label: 'Select', shortcut: 'V', action: () => setTool(TOOLS.SELECT) },
        { label: 'Orbit', shortcut: 'O', action: () => setTool(TOOLS.ORBIT) },
        { label: 'Pan', shortcut: 'H', action: () => setTool(TOOLS.PAN) },
        { separator: true, label: '' },
        { label: 'Move', shortcut: 'G', action: () => setTool(TOOLS.MOVE) },
        { label: 'Rotate', shortcut: 'R', action: () => setTool(TOOLS.ROTATE) },
        { separator: true, label: '' },
        { label: 'Push/Pull', shortcut: 'Z', action: () => setTool(TOOLS.PUSHPULL) },
        { label: 'Offset', shortcut: 'O', action: () => setTool(TOOLS.OFFSET) },
        { separator: true, label: '' },
        { label: 'Tape Measure', shortcut: 'M', action: () => setTool(TOOLS.MEASURE) },
        { label: 'Eraser', shortcut: 'T', action: () => setTool(TOOLS.TRIM) },
        { label: 'Paint Bucket', action: () => setTool(TOOLS.OBJECT) },
      ],
    },
    {
      label: 'Window',
      items: [
        { label: 'Default Tray' },
        { label: 'Entity Info' },
        { label: 'Materials' },
        { label: 'Components' },
        { label: 'Outliner' },
      ],
    },
    {
      label: 'Help',
      items: [
        { label: 'Keyboard Shortcuts' },
        { label: 'About RoomCraft' },
      ],
    },
  ];

  return (
    <header className="h-8 bg-[#f0f0f0] border-b border-neutral-300 flex items-center px-1 z-50 shrink-0" data-menubar>
      {/* Logo */}
      <div className="w-7 h-7 rounded flex items-center justify-center mr-1 shrink-0">
        <div className="w-5 h-5 rounded bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
          <span className="text-white text-[7px] font-black">RC</span>
        </div>
      </div>

      {/* Menu items */}
      <MenuBar menus={MENUS} />

      {/* SketchUp-style undo/redo icon buttons in the header toolbar */}
      <div className="flex items-center gap-0.5 ml-2 border-l border-neutral-300 pl-2">
        <HeaderBtn icon={Undo2} tip="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
        <HeaderBtn icon={Redo2} tip="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo} />
      </div>

      {/* Project name + dirty indicator */}
      <div className="ml-auto flex items-center gap-2 pr-2">
        <span className="text-[11px] text-neutral-600 hidden sm:block">{projectName}</span>
        {isDirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="Unsaved" />}
      </div>
    </header>
  );
}

// ─── Header icon button (SketchUp toolbar style) ────────────────────────────

function HeaderBtn({ icon: Icon, tip, onClick, disabled }: {
  icon: LucideIcon; tip: string; onClick: () => void; disabled?: boolean;
}) {
  return (
    <div className="relative group">
      <button
        onClick={onClick}
        disabled={disabled}
        className={`w-6 h-6 flex items-center justify-center rounded transition-all ${
          disabled
            ? 'text-neutral-300 cursor-not-allowed'
            : 'text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900'
        }`}
      >
        <Icon size={14} strokeWidth={disabled ? 1.2 : 1.8} />
      </button>
      <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 px-2 py-0.5 bg-[#1a1a1a] text-white text-[10px] rounded shadow-lg whitespace-nowrap pointer-events-none z-50 opacity-0 group-hover:opacity-100 transition-opacity">
        {tip}
      </div>
    </div>
  );
}

// ─── Menu Bar with Dropdowns ─────────────────────────────────────────────────

function MenuBar({ menus }: { menus: MenuDef[] }) {
  const [openMenu, setOpenMenu] = useState<number | null>(null);
  const hoverActive = useRef(false);

  // Close on outside click
  useEffect(() => {
    if (openMenu === null) return;
    function close(e: MouseEvent) {
      if (!(e.target as HTMLElement)?.closest('[data-menubar]')) {
        setOpenMenu(null);
        hoverActive.current = false;
      }
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [openMenu]);

  function handleClick(idx: number) {
    if (openMenu === idx) {
      setOpenMenu(null);
      hoverActive.current = false;
    } else {
      setOpenMenu(idx);
      hoverActive.current = true;
    }
  }

  function handleHover(idx: number) {
    if (hoverActive.current) setOpenMenu(idx);
  }

  function handleItemClick(item: MenuItem) {
    if (item.disabled || !item.action) return;
    item.action();
    setOpenMenu(null);
    hoverActive.current = false;
  }

  return (
    <div className="flex items-center h-full">
      {menus.map((menu, mi) => (
        <div key={mi} className="relative h-full">
          <button
            onClick={() => handleClick(mi)}
            onMouseEnter={() => handleHover(mi)}
            className={`h-full px-2.5 text-[11px] transition-colors ${
              openMenu === mi
                ? 'bg-[#d0d0d0] text-neutral-900'
                : 'text-neutral-700 hover:bg-[#e0e0e0]'
            }`}
          >
            {menu.label}
          </button>

          {openMenu === mi && (
            <div className="absolute top-full left-0 mt-0 min-w-[180px] bg-[#f5f5f5] border border-neutral-300 rounded-b shadow-xl py-1 z-[100]">
              {menu.items.map((item, ii) =>
                item.separator ? (
                  <div key={ii} className="h-px bg-neutral-300 my-1 mx-2" />
                ) : (
                  <button
                    key={ii}
                    onClick={() => handleItemClick(item)}
                    disabled={item.disabled}
                    className={`w-full flex items-center justify-between px-4 py-1 text-left text-[11px] transition-colors ${
                      item.disabled
                        ? 'text-neutral-400 cursor-default'
                        : 'text-neutral-700 hover:bg-[#d8e8f8] hover:text-neutral-900'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.shortcut && (
                      <span className="text-[10px] text-neutral-400 ml-4">{item.shortcut}</span>
                    )}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ZONE 2: LEFT TOOLBAR
// ═══════════════════════════════════════════════════════════════════════════════

function LeftToolbar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setTool = useEditorStore((s) => s.setTool);
  const [openFlyout, setOpenFlyout] = useState<number | null>(null);
  const [groupFace, setGroupFace] = useState<string[]>(
    TOOL_GROUPS.map((g) => g.tools[0].id)
  );
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);

  // Close flyout on outside click
  useEffect(() => {
    if (openFlyout === null) return;
    function close(e: MouseEvent) {
      if (!(e.target as HTMLElement)?.closest('[data-toolbar]')) setOpenFlyout(null);
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [openFlyout]);

  function handleToolSelect(groupIndex: number, toolId: ToolType) {
    setTool(toolId);
    setGroupFace((prev) => { const n = [...prev]; n[groupIndex] = toolId; return n; });
    setOpenFlyout(null);
  }

  function startLongPress(gi: number) {
    didLongPress.current = false;
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      if (TOOL_GROUPS[gi].tools.length > 1) setOpenFlyout(gi);
    }, 350);
  }

  function endLongPress(gi: number, faceToolId: ToolType) {
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; }
    if (!didLongPress.current) handleToolSelect(gi, faceToolId);
  }

  return (
    <div className="absolute top-3 left-3 z-20 flex flex-col bg-[#3c3c3c] rounded-md shadow-xl py-1 px-0.5" data-toolbar>
      {TOOL_GROUPS.map((group, gi) => {
        const faceId = groupFace[gi];
        const faceTool = group.tools.find((t) => t.id === faceId) ?? group.tools[0];
        const FaceIcon = faceTool.icon;
        const isGroupActive = group.tools.some((t) => t.id === activeTool);
        const isFlyoutOpen = openFlyout === gi;
        const hasMultiple = group.tools.length > 1;

        return (
          <div key={gi}>
            {gi > 0 && <div className="h-[1px] bg-[#5a5a5a] mx-1.5 my-1" />}
            <div className="relative group">
              <button
                onPointerDown={() => startLongPress(gi)}
                onPointerUp={() => endLongPress(gi, faceTool.id)}
                onPointerLeave={() => { if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; } }}
                onContextMenu={(e) => { e.preventDefault(); if (hasMultiple) setOpenFlyout(isFlyoutOpen ? null : gi); }}
                className={`w-9 h-9 flex items-center justify-center rounded transition-all relative ${
                  isGroupActive
                    ? 'bg-[#5a9fd4] text-white'
                    : 'text-[#bbb] hover:bg-[#4a4a4a] hover:text-white'
                }`}
              >
                <FaceIcon size={18} strokeWidth={1.5} />
                {hasMultiple && (
                  <span className="absolute bottom-[2px] right-[2px] border-l-[3px] border-l-transparent border-t-[3px] border-t-transparent border-r-[3px] border-r-[#888] border-b-[3px] border-b-[#888]" />
                )}
              </button>

              {/* Tooltip */}
              {!isFlyoutOpen && (
                <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 bg-[#1a1a1a] text-white text-[11px] rounded shadow-lg whitespace-nowrap pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity z-50 border border-[#444]">
                  {faceTool.label} <span className="text-[#888]">({faceTool.shortcut})</span>
                  {hasMultiple && <span className="text-[#666] ml-1">▸</span>}
                </div>
              )}

              {/* Flyout */}
              {isFlyoutOpen && (
                <div className="absolute left-full top-0 ml-1 flex flex-row bg-[#3c3c3c] rounded-md shadow-xl border border-[#555] py-0.5 px-0.5 z-50">
                  {group.tools.map((t) => {
                    const Icon = t.icon;
                    const isActive = activeTool === t.id;
                    return (
                      <div key={t.id} className="relative group/fly">
                        <button
                          onClick={() => handleToolSelect(gi, t.id)}
                          className={`w-9 h-9 flex items-center justify-center rounded transition-all ${
                            isActive
                              ? 'bg-[#5a9fd4] text-white'
                              : 'text-[#bbb] hover:bg-[#4a4a4a] hover:text-white'
                          }`}
                        >
                          <Icon size={18} strokeWidth={1.5} />
                        </button>
                        <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 px-2 py-1 bg-[#1a1a1a] text-white text-[10px] rounded shadow-lg whitespace-nowrap pointer-events-none opacity-0 group-hover/fly:opacity-100 transition-opacity z-50 border border-[#444]">
                          {t.label} ({t.shortcut})
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** @deprecated Replaced by inline long-press logic */

// ═══════════════════════════════════════════════════════════════════════════════
// ZONE 3: RIGHT INSPECTOR — SketchUp "Default Tray" style
// Collapsible accordion panels stacked vertically.
// ═══════════════════════════════════════════════════════════════════════════════

function RightInspector({ open, onToggle }: {
  open: boolean;
  onToggle: () => void;
  activeTab?: string;
  onTabChange?: (t: any) => void;
}) {
  if (!open) return null;

  return (
    <div className="absolute top-3 right-3 bottom-3 w-60 z-20 flex flex-col bg-[#f0f0f0] border border-neutral-300 rounded-lg shadow-xl overflow-hidden">
      {/* Tray header */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#e0e0e0] border-b border-neutral-300 shrink-0">
        <span className="text-[11px] font-semibold text-neutral-700">Default Tray</span>
        <button
          onClick={onToggle}
          className="w-5 h-5 flex items-center justify-center text-neutral-500 hover:text-neutral-800 rounded transition-colors"
        >
          <X size={11} />
        </button>
      </div>

      {/* Scrollable tray panels */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <TrayPanel title="Entity Info" defaultOpen>
          <EntityInfoPanel />
        </TrayPanel>
        <TrayPanel title="Materials" defaultOpen>
          <MaterialsPanel />
        </TrayPanel>
        <TrayPanel title="Components">
          <PlaceholderPanel text="Component browser — drag to insert" />
        </TrayPanel>
        <TrayPanel title="Styles">
          <PlaceholderPanel text="Visual style presets" />
        </TrayPanel>
        <TrayPanel title="Tags">
          <TagsPanel />
        </TrayPanel>
        <TrayPanel title="Scenes" defaultOpen>
          <ScenesPanel />
        </TrayPanel>
        <TrayPanel title="Outliner">
          <OutlinerPanel />
        </TrayPanel>
      </div>
    </div>
  );
}

// ─── Collapsible Tray Panel ──────────────────────────────────────────────────

function TrayPanel({ title, defaultOpen, children }: {
  title: string; defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className="border-b border-neutral-300">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-1.5 px-3 py-1.5 bg-[#e8e8e8] hover:bg-[#ddd] transition-colors text-left"
      >
        <span className={`text-[9px] text-neutral-500 transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
        <span className="text-[11px] font-medium text-neutral-700">{title}</span>
      </button>
      {open && <div className="bg-white">{children}</div>}
    </div>
  );
}

// ─── Entity Info Panel ───────────────────────────────────────────────────────

function EntityInfoPanel() {
  const objects = useEditorStore((s) => s.scene.objects);
  const selectedIds = useEditorStore((s) => s.selectedIds);

  if (selectedIds.length === 0) {
    return <div className="px-3 py-3 text-[10px] text-neutral-400 italic">No selection</div>;
  }

  const obj = objects.find((o) => o.id === selectedIds[0]);
  if (!obj) return <div className="px-3 py-3 text-[10px] text-neutral-400 italic">No selection</div>;

  const pos = obj.position;
  const rot = obj.rotation;
  const scale = obj.scale;

  return (
    <div className="px-3 py-2 space-y-1.5">
      <InfoRow label="Type" value={obj.type} />
      <InfoRow label="Name" value={obj.name} />
      <InfoRow label="Position" value={`${pos[0].toFixed(2)}, ${pos[1].toFixed(2)}, ${pos[2].toFixed(2)}`} />
      <InfoRow label="Rotation" value={`${rot[0].toFixed(1)}°, ${rot[1].toFixed(1)}°, ${rot[2].toFixed(1)}°`} />
      <InfoRow label="Scale" value={`${scale[0].toFixed(2)}, ${scale[1].toFixed(2)}, ${scale[2].toFixed(2)}`} />
      {selectedIds.length > 1 && (
        <div className="text-[10px] text-neutral-400">+{selectedIds.length - 1} more selected</div>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[10px] text-neutral-500">{label}</span>
      <span className="text-[10px] font-mono text-neutral-700">{value}</span>
    </div>
  );
}

// ─── Materials Panel ─────────────────────────────────────────────────────────

function MaterialsPanel() {
  const materials = useEditorStore((s) => s.scene.materials);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const applyMaterial = useEditorStore((s) => s.applyMaterial);

  function handleApply(materialId: string): void {
    if (selectedIds.length > 0) applyMaterial([...selectedIds], materialId);
  }

  return (
    <div className="p-2">
      {materials.length === 0 ? (
        <div className="text-[10px] text-neutral-400 italic text-center py-2">No materials</div>
      ) : (
        <div className="grid grid-cols-6 gap-1">
          {materials.slice(0, 36).map((mat) => (
            <button
              key={mat.id}
              onClick={() => handleApply(mat.id)}
              title={mat.name}
              className="w-full aspect-square rounded border border-neutral-200 hover:border-blue-400 hover:scale-110 transition-all"
              style={{ backgroundColor: mat.color }}
            />
          ))}
        </div>
      )}
      {selectedIds.length === 0 && materials.length > 0 && (
        <p className="text-[9px] text-neutral-400 mt-2 text-center">Select object to apply</p>
      )}
    </div>
  );
}

// ─── Tags Panel (Layers) ─────────────────────────────────────────────────────

function TagsPanel() {
  const tags = ['Untagged', 'Walls', 'Floors', 'Furniture', 'Fixtures'];
  return (
    <div className="px-3 py-2 space-y-1">
      {tags.map((tag) => (
        <div key={tag} className="flex items-center gap-2">
          <input type="checkbox" defaultChecked className="w-3 h-3 accent-blue-500" />
          <span className="text-[10px] text-neutral-700">{tag}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Scenes Panel (View Presets) ─────────────────────────────────────────────

function ScenesPanel() {
  const currentView = useEditorStore((s) => s.scene.camera.view);
  const cameraMode = useEditorStore((s) => s.scene.camera.mode);
  const updateCamera = useEditorStore((s) => s.updateCamera);

  function setView(view: ViewPreset): void {
    updateCamera({ view, mode: view === 'perspective' ? 'perspective' : 'orthographic' });
  }

  function toggleProjection(): void {
    const nextMode = cameraMode === 'perspective' ? 'orthographic' : 'perspective';
    updateCamera({ mode: nextMode, view: nextMode === 'perspective' ? 'perspective' : 'isometric' });
  }

  return (
    <div className="p-2 space-y-2">
      <button
        onClick={toggleProjection}
        className="w-full py-1.5 text-[10px] font-medium rounded border border-neutral-200 hover:border-blue-300 hover:bg-blue-50 transition-colors text-neutral-600"
      >
        {cameraMode === 'perspective' ? '⬡ Perspective' : '⬢ Orthographic'}
      </button>
      <div className="grid grid-cols-3 gap-1">
        {VIEW_PRESETS.map((v) => {
          const Icon = v.icon;
          const isActive = currentView === v.id;
          return (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded transition-all text-[9px] ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800'
              }`}
            >
              <Icon size={13} strokeWidth={isActive ? 2.2 : 1.5} />
              {v.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Outliner Panel ──────────────────────────────────────────────────────────

function OutlinerPanel() {
  const objects = useEditorStore((s) => s.scene.objects);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const select = useEditorStore((s) => s.select);

  if (objects.length === 0) {
    return <div className="px-3 py-3 text-[10px] text-neutral-400 italic text-center">Empty scene</div>;
  }

  return (
    <div className="py-0.5 max-h-40 overflow-y-auto">
      {[...objects].reverse().map((obj) => {
        const Icon = OBJ_ICON[obj.type] ?? Layers;
        const isSelected = selectedIds.includes(obj.id);
        return (
          <button
            key={obj.id}
            onClick={() => select(obj.id)}
            className={`w-full flex items-center gap-2 px-3 py-1 text-left transition-colors ${
              isSelected ? 'bg-blue-50 text-blue-700' : 'text-neutral-600 hover:bg-neutral-50'
            }`}
          >
            <Icon size={11} strokeWidth={1.8} className="shrink-0" />
            <span className="text-[10px] truncate">{obj.name}</span>
            <span className="ml-auto text-[8px] text-neutral-400">{obj.type}</span>
          </button>
        );
      })}
    </div>
  );
}

// ─── Placeholder Panel ───────────────────────────────────────────────────────

function PlaceholderPanel({ text }: { text: string }) {
  return <div className="px-3 py-4 text-[10px] text-neutral-400 italic text-center">{text}</div>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ZONE 4: BOTTOM STATUS BAR — SketchUp style
// Left: tool tip | Center: selection info | Right: VCB + coordinates
// ═══════════════════════════════════════════════════════════════════════════════

function BottomStatusBar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const objects = useEditorStore((s) => s.scene.objects);
  const cursorWorldPos = useEditorStore((s) => s.cursorWorldPos);
  const helpText = TOOL_HELP[activeTool] ?? 'Ready';

  // Selection summary
  const selectionText = selectedIds.length === 0
    ? ''
    : selectedIds.length === 1
      ? objects.find((o) => o.id === selectedIds[0])?.name ?? '1 entity'
      : `${selectedIds.length} entities`;

  const [cx, cy, cz] = cursorWorldPos;

  return (
    <div className="h-7 bg-[#e8e8e8] border-t border-neutral-300 flex items-center px-2 z-50 shrink-0 gap-2">
      {/* Left: contextual help */}
      <span className="text-[10px] text-neutral-600 truncate flex-1 min-w-0">
        {helpText}
      </span>

      {/* Center: selection info */}
      {selectionText && (
        <span className="text-[10px] text-neutral-500 border-l border-neutral-300 pl-2 whitespace-nowrap">
          {selectionText}
        </span>
      )}

      {/* Coordinates */}
      <span className="text-[9px] font-mono text-neutral-400 border-l border-neutral-300 pl-2 whitespace-nowrap hidden sm:block">
        [{cx.toFixed(2)}, {cy.toFixed(2)}, {cz.toFixed(2)}]
      </span>

      {/* VCB dimension input */}
      <div className="border-l border-neutral-300 pl-2">
        <VCBInput />
      </div>
    </div>
  );
}

// ─── VCB Label Map (tool-contextual) ───────────────────────────────────────

const VCB_LABELS: Record<string, string> = {
  [TOOLS.SIMPLELINE]: 'Length',
  [TOOLS.LINE]: 'Length',
  [TOOLS.RECTANGLE]: 'Dimensions',
  [TOOLS.CIRCLE]: 'Radius',
  [TOOLS.ARC]: 'Radius',
  [TOOLS.MOVE]: 'Distance',
  [TOOLS.ROTATE]: 'Angle',
  [TOOLS.PUSHPULL]: 'Distance',
  [TOOLS.OFFSET]: 'Offset',
  [TOOLS.MEASURE]: 'Distance',
};

function VCBInput() {
  const userInputRef = useRef('');
  const [userText, setUserText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const vcbDisplay = useEditorStore((s) => s.vcbDisplay);
  const vcbLabel = useEditorStore((s) => s.vcbLabel);
  const activeTool = useEditorStore((s) => s.activeTool);

  // Dynamic label: store override > tool-based default
  const label = vcbLabel || VCB_LABELS[activeTool] || 'Length';

  // Global keydown: capture number/symbol keys to auto-focus VCB (SketchUp behavior)
  useEffect(() => {
    function onGlobalKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      // Don't capture when modifier keys are held (Ctrl+Z, Ctrl+C, etc.)
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9.\-'"m,;x]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        userInputRef.current += e.key;
        setUserText(userInputRef.current);
        setIsTyping(true);
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onGlobalKey, true);
    return () => window.removeEventListener('keydown', onGlobalKey, true);
  }, []);

  const handleKeyDown = useCallback((e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const val = userInputRef.current.trim();
      if (val) dispatchVCBInput(val);
      userInputRef.current = '';
      setUserText('');
      setIsTyping(false);
      inputRef.current?.blur();
      e.preventDefault();
    } else if (e.key === 'Escape') {
      userInputRef.current = '';
      setUserText('');
      setIsTyping(false);
      inputRef.current?.blur();
    }
    e.stopPropagation();
  }, []);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    userInputRef.current = e.target.value;
    setUserText(e.target.value);
    setIsTyping(true);
  }, []);

  const handleBlur = useCallback(() => {
    if (!userInputRef.current) {
      setIsTyping(false);
    }
  }, []);

  // Compute display value directly — no useEffect race condition
  const displayValue = isTyping ? userText : vcbDisplay;

  return (
    <div className="flex items-center gap-1">
      <span className="text-[9px] text-neutral-500 font-medium whitespace-nowrap">{label}:</span>
      <input
        ref={inputRef}
        type="text"
        value={displayValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder="—"
        className={`w-24 px-1.5 py-0 text-[10px] font-mono border rounded-sm outline-none transition-colors h-[18px] ${
          isTyping
            ? 'bg-white border-blue-400 ring-1 ring-blue-100 text-neutral-900'
            : 'bg-white border-neutral-300 text-neutral-700'
        }`}
      />
    </div>
  );
}

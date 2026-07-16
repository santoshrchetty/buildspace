'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Eye, EyeOff, Lock, Unlock, Trash2,
  Minus, Box, Circle, Square, Layers,
  Home, DoorOpen, PanelTop, FolderOpen, Folder,
  FolderPlus, FolderMinus, ChevronRight, ChevronDown,
} from 'lucide-react';
import { useEditorStore } from '@/store';
import type { ObjectType, GroupObject } from '@/types';
import type { LucideIcon } from 'lucide-react';

const TYPE_ICON: Record<string, LucideIcon> = {
  wall: Minus, floor: Square, box: Box, cylinder: Circle, sphere: Circle,
  plane: Square, profile: Layers, csg: Box, door: DoorOpen,
  window: PanelTop, 'sliding-door': PanelTop, furniture: Home,
  group: Folder,
};

const TYPE_COLOR: Record<string, string> = {
  wall: '#6b7280', floor: '#8b5cf6', box: '#3b82f6', cylinder: '#06b6d4',
  sphere: '#ec4899', plane: '#84cc16', profile: '#f59e0b', csg: '#ef4444',
  door: '#78716c', window: '#64748b', 'sliding-door': '#64748b', group: '#f59e0b',
};

export function OutlinerPanel() {
  const objects = useEditorStore((s) => s.scene.objects);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const select = useEditorStore((s) => s.select);
  const selectMultiple = useEditorStore((s) => s.selectMultiple);
  const updateObject = useEditorStore((s) => s.updateObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const groupObjects = useEditorStore((s) => s.groupObjects);
  const ungroupObjects = useEditorStore((s) => s.ungroupObjects);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  function commitRename() {
    if (editingId && editName.trim()) updateObject(editingId, { name: editName.trim() });
    setEditingId(null);
  }

  function toggleCollapse(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  // IDs that are children of a group — hidden at top level
  const childIds = new Set(
    objects.filter((o) => o.type === 'group').flatMap((o) => (o as GroupObject).childIds)
  );

  // Top-level objects (not children of any group), newest first
  const topLevel = [...objects].reverse().filter((o) => !childIds.has(o.id));

  function handleRowClick(e: React.MouseEvent, id: string, allIds: string[]) {
    if (e.shiftKey) {
      const next = selectedIds.includes(id)
        ? selectedIds.filter((s) => s !== id)
        : [...selectedIds, ...allIds.filter((i) => !selectedIds.includes(i))];
      selectMultiple(next);
    } else if (e.ctrlKey || e.metaKey) {
      const next = selectedIds.includes(id)
        ? selectedIds.filter((s) => s !== id)
        : [...selectedIds, id];
      selectMultiple(next);
    } else {
      select(id);
    }
  }

  function renderRow(obj: ObjectType, depth = 0) {
    const isSelected = selectedIds.includes(obj.id);
    const Icon = TYPE_ICON[obj.type] ?? Layers;
    const color = TYPE_COLOR[obj.type] ?? '#9ca3af';
    const isGroup = obj.type === 'group';
    const isCollapsed = collapsed.has(obj.id);
    const children = isGroup
      ? (obj as GroupObject).childIds.map((id) => objects.find((o) => o.id === id)).filter(Boolean) as ObjectType[]
      : [];

    return (
      <div key={obj.id}>
        <div
          onClick={(e) => handleRowClick(e, obj.id, isGroup ? [obj.id, ...(obj as GroupObject).childIds] : [obj.id])}
          onDoubleClick={() => { setEditingId(obj.id); setEditName(obj.name); }}
          style={{ paddingLeft: depth * 12 + 8 }}
          className={`group flex items-center gap-1.5 pr-2 py-[3px] cursor-pointer select-none transition-colors ${
            isSelected
              ? 'bg-blue-50 border-l-2 border-blue-500'
              : 'border-l-2 border-transparent hover:bg-[#f0f0f0]'
          }`}
        >
          {/* Collapse toggle for groups */}
          {isGroup ? (
            <button
              onClick={(e) => { e.stopPropagation(); toggleCollapse(obj.id); }}
              className="w-3 h-3 flex items-center justify-center text-[#888] shrink-0"
            >
              {isCollapsed ? <ChevronRight size={9} /> : <ChevronDown size={9} />}
            </button>
          ) : (
            <span className="w-3 shrink-0" />
          )}

          <Icon size={11} style={{ color, flexShrink: 0 }} strokeWidth={2} />

          {editingId === obj.id ? (
            <input
              ref={inputRef}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setEditingId(null);
                e.stopPropagation();
              }}
              onClick={(e) => e.stopPropagation()}
              className="flex-1 min-w-0 text-[11px] bg-white border border-blue-400 rounded px-1 py-0 outline-none"
            />
          ) : (
            <span className={`flex-1 min-w-0 truncate text-[11px] ${isSelected ? 'text-[#111] font-medium' : 'text-[#333]'}`}>
              {obj.name}
              {isGroup && <span className="ml-1 text-[8px] text-[#aaa]">({children.length})</span>}
            </span>
          )}

          <div className={`flex items-center gap-0.5 shrink-0 ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
            <button
              onClick={(e) => { e.stopPropagation(); updateObject(obj.id, { visible: !obj.visible }); }}
              className="w-4 h-4 flex items-center justify-center text-[#888] hover:text-[#333] rounded"
              title={obj.visible ? 'Hide' : 'Show'}
            >
              {obj.visible ? <Eye size={10} /> : <EyeOff size={10} className="text-[#bbb]" />}
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); updateObject(obj.id, { locked: !obj.locked }); }}
              className="w-4 h-4 flex items-center justify-center text-[#888] hover:text-[#333] rounded"
              title={obj.locked ? 'Unlock' : 'Lock'}
            >
              {obj.locked ? <Lock size={10} className="text-amber-500" /> : <Unlock size={10} />}
            </button>
            {isSelected && isGroup && (
              <button
                onClick={(e) => { e.stopPropagation(); ungroupObjects(obj.id); }}
                className="w-4 h-4 flex items-center justify-center text-[#888] hover:text-orange-500 rounded"
                title="Ungroup (Ctrl+Shift+G)"
              >
                <FolderMinus size={10} />
              </button>
            )}
            {isSelected && (
              <button
                onClick={(e) => { e.stopPropagation(); deleteObject(obj.id); }}
                className="w-4 h-4 flex items-center justify-center text-[#888] hover:text-red-500 rounded"
                title="Delete"
              >
                <Trash2 size={10} />
              </button>
            )}
          </div>
        </div>

        {/* Children */}
        {isGroup && !isCollapsed && children.map((child) => renderRow(child, depth + 1))}
      </div>
    );
  }

  const canGroup = selectedIds.length >= 2 && !selectedIds.some((id) => {
    const o = objects.find((obj) => obj.id === id);
    return o?.type === 'group';
  });
  const canUngroup = selectedIds.length === 1 && objects.find((o) => o.id === selectedIds[0])?.type === 'group';

  return (
    <div className="flex flex-col border-b border-[#d8d8d8]" style={{ maxHeight: 220 }}>
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#e0e0e0] shrink-0">
        <span className="text-[10px] text-[#888] uppercase tracking-widest font-medium">Outliner</span>
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-[#aaa]">{objects.length}</span>
          <button
            onClick={() => canGroup && groupObjects([...selectedIds])}
            disabled={!canGroup}
            title="Group selected (Ctrl+G)"
            className={`w-4 h-4 flex items-center justify-center rounded transition-colors ${canGroup ? 'text-[#555] hover:text-blue-600' : 'text-[#ccc] cursor-not-allowed'}`}
          >
            <FolderPlus size={11} />
          </button>
          <button
            onClick={() => canUngroup && ungroupObjects(selectedIds[0])}
            disabled={!canUngroup}
            title="Ungroup (Ctrl+Shift+G)"
            className={`w-4 h-4 flex items-center justify-center rounded transition-colors ${canUngroup ? 'text-[#555] hover:text-orange-500' : 'text-[#ccc] cursor-not-allowed'}`}
          >
            <FolderMinus size={11} />
          </button>
        </div>
      </div>

      <div className="overflow-y-auto flex-1">
        {objects.length === 0 && (
          <div className="px-3 py-3 text-[11px] text-[#aaa] italic">No objects</div>
        )}
        {topLevel.map((obj) => renderRow(obj))}
      </div>
    </div>
  );
}

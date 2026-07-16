'use client';

import { useState } from 'react';
import {
  Box,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Rotate3D,
} from 'lucide-react';
import { useEditorStore } from '@/store';
import type { ViewPreset } from '@/types';
import type { LucideIcon } from 'lucide-react';

interface ViewDef {
  id: ViewPreset;
  label: string;
  icon: LucideIcon;
  description: string;
}

const views: ViewDef[] = [
  { id: 'isometric', label: 'Iso', icon: Box, description: 'Isometric view' },
  { id: 'top', label: 'Top', icon: ArrowDown, description: 'Top-down view' },
  { id: 'front', label: 'Front', icon: Eye, description: 'Front view' },
  { id: 'back', label: 'Back', icon: EyeOff, description: 'Back view' },
  { id: 'left', label: 'Left', icon: ArrowLeft, description: 'Left side view' },
  { id: 'right', label: 'Right', icon: ArrowRight, description: 'Right side view' },
  { id: 'bottom', label: 'Btm', icon: ArrowUp, description: 'Bottom view' },
  { id: 'perspective', label: '3D', icon: Rotate3D, description: 'Perspective view' },
];

export function ViewControls() {
  const currentView = useEditorStore((s) => s.scene.camera.view);
  const updateCamera = useEditorStore((s) => s.updateCamera);
  const [tooltip, setTooltip] = useState<string | null>(null);

  function setView(view: ViewPreset) {
    const isOrtho = view !== 'perspective';
    updateCamera({ view, mode: isOrtho ? 'orthographic' : 'perspective' });
  }

  return (
    <div className="border-b border-[#d8d8d8] p-2">
      <div className="text-[10px] text-[#888] uppercase tracking-widest font-medium mb-2 px-1">View</div>
      <div className="grid grid-cols-4 gap-1">
        {views.map((v) => {
          const Icon = v.icon;
          const isActive = currentView === v.id;
          return (
            <div key={v.id} className="relative group">
              <button
                onClick={() => setView(v.id)}
                className={`w-full flex flex-col items-center gap-0.5 py-1.5 rounded transition-all ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-[#555] hover:text-[#111] hover:bg-[#e0e0e0]'
                }`}
              >
                <Icon size={13} strokeWidth={isActive ? 2.5 : 1.8} />
                <span className="text-[9px] leading-tight">{v.label}</span>
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2 py-1 bg-white border border-[#d0d0d0] text-[#222] text-[10px] rounded shadow-md whitespace-nowrap pointer-events-none z-50 opacity-0 group-hover:opacity-100 transition-opacity">
                {v.description}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

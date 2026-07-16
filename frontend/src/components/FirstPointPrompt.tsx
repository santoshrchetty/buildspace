'use client';

import { useState, useRef, useEffect } from 'react';
import { useWorkPlaneStore } from '@/store/workPlaneStore';
import { uvToWorld } from '@/engine/sketchPlane';

interface Props {
  toolName: string;
  hint: string;
  mode: 'point' | 'corner' | 'center' | 'center-arc';
  /** Callback receives UV coordinates on the active work plane. */
  onConfirm: (u: number, v: number) => void;
  onDismiss: () => void;
}

/**
 * Coordinate input prompt showing world X, Y, Z — all editable.
 * The normal-axis field is pre-filled from the work plane offset.
 * On confirm, the U/V values are passed to the tool; the normal-axis value
 * is used to temporarily adjust the work plane offset for that point.
 */
export function FirstPointPrompt({ toolName, hint, mode, onConfirm, onDismiss }: Props) {
  const { sketchPlane, active, offset } = useWorkPlaneStore();

  const isCenter = mode === 'center' || mode === 'center-arc';

  // Determine axis layout based on active plane
  // Each entry: [label, initial value, role: 'u' | 'v' | 'n']
  type AxisRole = 'u' | 'v' | 'n';
  let axes: { label: string; role: AxisRole; initial: string }[];

  if (active.id === 'ground') {
    // Ground: normal = Three.js Y (world Z up). Editable: X(u), Y-depth(v), Z-up(n=offset)
    axes = [
      { label: isCenter ? 'cX' : 'X', role: 'u', initial: '0' },
      { label: isCenter ? 'cY' : 'Y', role: 'v', initial: '0' },
      { label: 'Z', role: 'n', initial: String(offset) },
    ];
  } else if (active.id === 'front') {
    // Front: normal = Three.js Z (world Y depth). Editable: X(u), Z-up(v), Y-depth(n=offset)
    axes = [
      { label: isCenter ? 'cX' : 'X', role: 'u', initial: '0' },
      { label: isCenter ? 'cZ' : 'Z', role: 'v', initial: '0' },
      { label: 'Y', role: 'n', initial: String(offset) },
    ];
  } else if (active.id === 'side') {
    // Side: normal = Three.js X (world X). Editable: Y-depth(u), Z-up(v), X(n=offset)
    axes = [
      { label: isCenter ? 'cY' : 'Y', role: 'u', initial: '0' },
      { label: isCenter ? 'cZ' : 'Z', role: 'v', initial: '0' },
      { label: 'X', role: 'n', initial: String(offset) },
    ];
  } else {
    // Arbitrary plane
    axes = [
      { label: 'U', role: 'u', initial: '0' },
      { label: 'V', role: 'v', initial: '0' },
      { label: 'N', role: 'n', initial: String(offset) },
    ];
  }

  const [values, setValues] = useState<string[]>(axes.map(a => a.initial));
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => { firstRef.current?.focus(); }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onDismiss();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  function handleConfirm() {
    const parsed = values.map(v => parseFloat(v) || 0);
    let uVal = 0, vVal = 0;
    for (let i = 0; i < axes.length; i++) {
      if (axes[i].role === 'u') uVal = parsed[i];
      if (axes[i].role === 'v') vVal = parsed[i];
    }
    // If the user changed the normal-axis value, temporarily set offset
    const nIdx = axes.findIndex(a => a.role === 'n');
    if (nIdx >= 0) {
      const nVal = parsed[nIdx];
      if (nVal !== offset) {
        useWorkPlaneStore.getState().setOffset(nVal);
      }
    }
    onConfirm(uVal, vVal);
  }

  // Compute world preview
  const parsed = values.map(v => parseFloat(v) || 0);
  let uVal = 0, vVal = 0, nVal = offset;
  for (let i = 0; i < axes.length; i++) {
    if (axes[i].role === 'u') uVal = parsed[i];
    if (axes[i].role === 'v') vVal = parsed[i];
    if (axes[i].role === 'n') nVal = parsed[i];
  }
  // Build a temporary sketch plane with the user's N value to show correct preview
  const previewPlane = nVal === offset ? sketchPlane : {
    ...sketchPlane,
    origin: [
      sketchPlane.origin[0] + sketchPlane.normal[0] * (nVal - offset),
      sketchPlane.origin[1] + sketchPlane.normal[1] * (nVal - offset),
      sketchPlane.origin[2] + sketchPlane.normal[2] * (nVal - offset),
    ] as [number, number, number],
  };
  const worldPt = uvToWorld(uVal, vVal, previewPlane);

  return (
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white/95 backdrop-blur border border-[#d0d0d0] rounded-lg shadow-lg p-4 z-50 min-w-[240px]">
      <div className="text-[13px] font-semibold text-[#333] mb-1">{toolName}</div>
      <div className="text-[11px] text-[#888] mb-3">{hint}</div>

      {axes.map((axis, i) => (
        <div key={axis.label} className="flex items-center gap-2 mb-2">
          <label className="text-[11px] text-[#666] w-6">{axis.label}</label>
          <input
            ref={i === 0 ? firstRef : undefined}
            type="number"
            value={values[i]}
            step={0.25}
            onChange={(e) => {
              const next = [...values];
              next[i] = e.target.value;
              setValues(next);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirm();
              if (e.key === 'Escape') onDismiss();
              e.stopPropagation();
            }}
            className={`flex-1 px-2 py-1 text-xs border rounded focus:border-blue-500 focus:outline-none ${
              axis.role === 'n' ? 'border-[#e0e0e0] bg-[#fafafa]' : 'border-[#d0d0d0]'
            }`}
          />
        </div>
      ))}

      {/* World coordinate preview */}
      <div className="text-[10px] text-[#aaa] mb-3 font-mono">
        World: ({worldPt[0].toFixed(2)}, {worldPt[1].toFixed(2)}, {worldPt[2].toFixed(2)})
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleConfirm}
          className="flex-1 px-3 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
        >
          Confirm
        </button>
        <button
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs text-[#666] border border-[#d0d0d0] rounded hover:bg-[#f0f0f0] transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

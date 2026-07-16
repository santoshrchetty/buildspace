'use client';

import { useState, useEffect, useRef } from 'react';
import { useEditorStore } from '@/store';
import type { WallObject, PrimitiveObject, ProfileObject, OpeningObject } from '@/types';

export function DimensionPanel() {
  const selectedId = useEditorStore((s) => s.selectedId);
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);

  const selected = objects.find((o) => o.id === selectedId);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="text-[10px] text-[#888] uppercase tracking-widest font-medium px-3 py-2 border-b border-[#d8d8d8]">Properties</div>
      {!selected ? (
        <div className="px-3 py-4 text-[11px] text-[#aaa] italic">Select an object</div>
      ) : (
        <div className="px-3 py-2">
          <div className="text-xs font-medium text-[#333] mb-3">{selected.name}</div>

          <FieldGroup label="Position">
            <NumInput label="X" value={selected.position[0]} onChange={(v) => updateObject(selected.id, { position: [v, selected.position[1], selected.position[2]] })} />
            <NumInput label="Y" value={selected.position[1]} onChange={(v) => updateObject(selected.id, { position: [selected.position[0], v, selected.position[2]] })} />
            <NumInput label="Z" value={selected.position[2]} onChange={(v) => updateObject(selected.id, { position: [selected.position[0], selected.position[1], v] })} />
          </FieldGroup>

          <FieldGroup label="Rotation °">
            <NumInput label="X" value={toDeg(selected.rotation[0])} onChange={(v) => updateObject(selected.id, { rotation: [toRad(v), selected.rotation[1], selected.rotation[2]] })} />
            <NumInput label="Y" value={toDeg(selected.rotation[1])} onChange={(v) => updateObject(selected.id, { rotation: [selected.rotation[0], toRad(v), selected.rotation[2]] })} />
            <NumInput label="Z" value={toDeg(selected.rotation[2])} onChange={(v) => updateObject(selected.id, { rotation: [selected.rotation[0], selected.rotation[1], toRad(v)] })} />
          </FieldGroup>

          <FieldGroup label="Scale">
            <NumInput label="X" value={selected.scale[0]} onChange={(v) => updateObject(selected.id, { scale: [v, selected.scale[1], selected.scale[2]] })} step={0.1} />
            <NumInput label="Y" value={selected.scale[1]} onChange={(v) => updateObject(selected.id, { scale: [selected.scale[0], v, selected.scale[2]] })} step={0.1} />
            <NumInput label="Z" value={selected.scale[2]} onChange={(v) => updateObject(selected.id, { scale: [selected.scale[0], selected.scale[1], v] })} step={0.1} />
          </FieldGroup>

          {selected.type === 'wall' && <WallDimensions obj={selected as WallObject} />}
          {(selected.type === 'box' || selected.type === 'cylinder' || selected.type === 'sphere') && <PrimitiveDimensions obj={selected as PrimitiveObject} />}
          {selected.type === 'profile' && <ProfileDimensions obj={selected as ProfileObject} />}
          {(selected.type === 'door' || selected.type === 'window') && <OpeningDimensions obj={selected as OpeningObject} />}
        </div>
      )}
    </div>
  );
}

function WallDimensions({ obj }: { obj: WallObject }) {
  const updateObject = useEditorStore((s) => s.updateObject);
  const dx = obj.end[0] - obj.start[0];
  const dz = obj.end[1] - obj.start[1];
  const length = Math.sqrt(dx * dx + dz * dz);

  function setLength(newLen: number) {
    if (newLen <= 0) return;
    const angle = Math.atan2(dz, dx);
    const newEnd: [number, number] = [
      obj.start[0] + Math.cos(angle) * newLen,
      obj.start[1] + Math.sin(angle) * newLen,
    ];
    updateObject(obj.id, { end: newEnd });
  }

  return (
    <FieldGroup label="Wall">
      <NumInput label="Length" value={length} onChange={setLength} step={0.1} />
      <NumInput label="Height" value={obj.height} onChange={(v) => updateObject(obj.id, { height: Math.max(0.1, v) })} step={0.1} />
      <NumInput label="Thick" value={obj.thickness} onChange={(v) => updateObject(obj.id, { thickness: Math.max(0.01, v) })} step={0.01} />
    </FieldGroup>
  );
}

function PrimitiveDimensions({ obj }: { obj: PrimitiveObject }) {
  const updateObject = useEditorStore((s) => s.updateObject);
  const dims = obj.dimensions;

  function setDim(key: string, value: number) {
    updateObject(obj.id, { dimensions: { ...dims, [key]: Math.max(0.01, value) } });
  }

  if (obj.type === 'box') {
    return (
      <FieldGroup label="Box">
        <NumInput label="W" value={dims.width ?? 1} onChange={(v) => setDim('width', v)} step={0.1} />
        <NumInput label="H" value={dims.height ?? 1} onChange={(v) => setDim('height', v)} step={0.1} />
        <NumInput label="D" value={dims.depth ?? 1} onChange={(v) => setDim('depth', v)} step={0.1} />
      </FieldGroup>
    );
  }
  if (obj.type === 'cylinder') {
    return (
      <FieldGroup label="Cylinder">
        <NumInput label="R" value={dims.radius ?? 0.5} onChange={(v) => setDim('radius', v)} step={0.1} />
        <NumInput label="H" value={dims.height ?? 1} onChange={(v) => setDim('height', v)} step={0.1} />
      </FieldGroup>
    );
  }
  if (obj.type === 'sphere') {
    return (
      <FieldGroup label="Sphere">
        <NumInput label="R" value={dims.radius ?? 0.5} onChange={(v) => setDim('radius', v)} step={0.1} />
      </FieldGroup>
    );
  }
  return null;
}

function ProfileDimensions({ obj }: { obj: ProfileObject }) {
  const updateObject = useEditorStore((s) => s.updateObject);

  // For open lines (2-point), show start/end instead of center position
  const isLine = obj.shape === 'polygon' && !obj.closed && obj.points && obj.points.length === 2;

  if (isLine && obj.points) {
    const startX = obj.points[0][0] + obj.position[0];
    const startZ = obj.points[0][1] + obj.position[2];
    const endX = obj.points[1][0] + obj.position[0];
    const endZ = obj.points[1][1] + obj.position[2];
    const dx = endX - startX;
    const dz = endZ - startZ;
    const length = Math.sqrt(dx * dx + dz * dz);

    function setStartPt(x: number, z: number) {
      const cx = (x + endX) / 2;
      const cz = (z + endZ) / 2;
      updateObject(obj.id, {
        position: [cx, obj.position[1], cz],
        points: [[x - cx, z - cz], [endX - cx, endZ - cz]],
      });
    }

    function setEndPt(x: number, z: number) {
      const cx = (startX + x) / 2;
      const cz = (startZ + z) / 2;
      updateObject(obj.id, {
        position: [cx, obj.position[1], cz],
        points: [[startX - cx, startZ - cz], [x - cx, z - cz]],
      });
    }

    function setLength(newLen: number) {
      if (newLen <= 0 || length < 0.01) return;
      const nx = endX + (dx / length) * (newLen - length);
      const nz = endZ + (dz / length) * (newLen - length);
      setEndPt(nx, nz);
    }

    return (
      <>
        <FieldGroup label="Start">
          <NumInput label="X" value={startX} onChange={(v) => setStartPt(v, startZ)} />
          <NumInput label="Z" value={startZ} onChange={(v) => setStartPt(startX, v)} />
        </FieldGroup>
        <FieldGroup label="End">
          <NumInput label="X" value={endX} onChange={(v) => setEndPt(v, endZ)} />
          <NumInput label="Z" value={endZ} onChange={(v) => setEndPt(endX, v)} />
        </FieldGroup>
        <FieldGroup label="Line">
          <NumInput label="Length" value={length} onChange={setLength} step={0.1} />
        </FieldGroup>
      </>
    );
  }

  return (
    <FieldGroup label="Profile">
      {obj.shape === 'circle' && (
        <NumInput label="Radius" value={obj.radius ?? 1} onChange={(v) => updateObject(obj.id, { radius: Math.max(0.01, v) })} step={0.1} />
      )}
      <NumInput label="Extrude" value={obj.extrudeHeight} onChange={(v) => updateObject(obj.id, { extrudeHeight: Math.max(0, v) })} step={0.1} />
    </FieldGroup>
  );
}

function OpeningDimensions({ obj }: { obj: OpeningObject }) {
  const updateObject = useEditorStore((s) => s.updateObject);

  return (
    <FieldGroup label={obj.type === 'door' ? 'Door' : 'Window'}>
      <NumInput label="W" value={obj.width} onChange={(v) => updateObject(obj.id, { width: Math.max(0.1, v) })} step={0.1} />
      <NumInput label="H" value={obj.height} onChange={(v) => updateObject(obj.id, { height: Math.max(0.1, v) })} step={0.1} />
      <NumInput label="Sill" value={obj.sillHeight} onChange={(v) => updateObject(obj.id, { sillHeight: Math.max(0, v) })} step={0.1} />
      <NumInput label="Pos" value={obj.t} onChange={(v) => updateObject(obj.id, { t: Math.max(0.05, Math.min(0.95, v)) })} step={0.05} />
    </FieldGroup>
  );
}

// --- Shared UI ---

function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="text-[10px] text-[#888] uppercase tracking-widest font-medium mb-1.5">{label}</div>
      <div className="flex gap-1.5">{children}</div>
    </div>
  );
}

function NumInput({ label, value, onChange, step = 0.25 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localText, setLocalText] = useState(round(value).toString());
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setLocalText(round(value).toString());
  }, [value, focused]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const newText = e.target.value;
    setLocalText(newText);
    const parsed = parseFloat(newText);
    if (!isNaN(parsed)) onChange(parsed);
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter') inputRef.current?.blur();
    if (e.key === 'Escape') {
      setLocalText(round(value).toString());
      inputRef.current?.blur();
    }
  }

  return (
    <div className="flex-1 min-w-0">
      <div className="text-[9px] text-[#888] mb-0.5">{label}</div>
      <input
        ref={inputRef}
        type="text"
        value={localText}
        onChange={handleChange}
        onFocus={() => { setFocused(true); inputRef.current?.select(); }}
        onBlur={() => setFocused(false)}
        onKeyDown={handleKey}
        className="w-full px-1.5 py-1 text-[11px] bg-white border border-[#d0d0d0] text-[#222] rounded outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-200 transition-colors"
      />
    </div>
  );
}

function round(v: number) { return Math.round(v * 1000) / 1000; }
function toDeg(rad: number) { return round(rad * (180 / Math.PI)); }
function toRad(deg: number) { return deg * (Math.PI / 180); }

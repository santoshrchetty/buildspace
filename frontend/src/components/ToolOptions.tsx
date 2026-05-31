'use client';

import { useState, useEffect } from 'react';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { EDITOR } from '@/constants';
import { UNIT_SYSTEMS, fromMeters, toMeters } from '@/constants/units';
import type { UnitSystem } from '@/constants/units';

// Store pre-placement dimensions globally so tools can read them (always in meters)
export const toolDefaults: {
  wall: { height: number; thickness: number };
  door: { width: number; height: number; sillHeight: number };
  window: { width: number; height: number; sillHeight: number };
  slidingDoor: { width: number; height: number; sillHeight: number; panels: number };
  room: { height: number; thickness: number; width: number; depth: number };
  box: { width: number; height: number; depth: number };
  cylinder: { radius: number; height: number };
  sphere: { radius: number };
} = {
  wall: { height: EDITOR.DEFAULT_WALL_HEIGHT, thickness: EDITOR.DEFAULT_WALL_THICKNESS },
  door: { width: 0.9, height: 2.1, sillHeight: 0 },
  window: { width: 1.2, height: 1.2, sillHeight: 0.9 },
  slidingDoor: { width: 2.4, height: 2.1, sillHeight: 0, panels: 2 },
  room: { height: EDITOR.DEFAULT_WALL_HEIGHT, thickness: EDITOR.DEFAULT_WALL_THICKNESS, width: 4, depth: 3 },
  box: { width: 1, height: 1, depth: 1 },
  cylinder: { radius: 0.5, height: 1 },
  sphere: { radius: 0.5 },
};

export function ToolOptions() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const unit = useEditorStore((s) => s.scene.settings.unit);
  const updateSettings = useEditorStore((s) => s.updateSettings);

  const toolPanel = (() => {
    switch (activeTool) {
      case TOOLS.WALL: return <WallDrawOptions unit={unit} />;
      case TOOLS.DOOR: return <DoorOptions unit={unit} />;
      case TOOLS.WINDOW: return <WindowOptions unit={unit} />;
      case TOOLS.SLIDINGDOOR: return <SlidingDoorOptions unit={unit} />;
      case TOOLS.ROOM: return <RoomOptions unit={unit} />;
      case TOOLS.EXTRUDE: return <ExtrudeOptions unit={unit} />;
      case TOOLS.PUSHPULL: return <PushPullOptions unit={unit} />;
      case TOOLS.OFFSET: return <OffsetOptions unit={unit} />;
      case TOOLS.SIMPLELINE:
      case TOOLS.LINE:
      case TOOLS.ARC:
      case TOOLS.CIRCLE:
      case TOOLS.RECTANGLE:
        return <DrawOptions unit={unit} />;
      default: return null;
    }
  })();

  return (
    <>
      {/* Unit selector */}
      <div className="absolute bottom-4 right-4 z-10 bg-[#1e1e1e] border border-[#2e2e2e] rounded-lg shadow px-2 py-1 flex items-center gap-1">
        {UNIT_SYSTEMS.map((u) => (
          <button
            key={u}
            onClick={() => updateSettings({ unit: u })}
            className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
              unit === u ? 'bg-blue-600 text-white' : 'text-[#666] hover:text-white hover:bg-[#2a2a2a]'
            }`}
          >
            {u}
          </button>
        ))}
      </div>

      {toolPanel}
    </>
  );
}

function WallDrawOptions({ unit }: { unit: UnitSystem }) {
  useDrawState();
  const [h, setH] = useState(toolDefaults.wall.height);
  const [t, setT] = useState(toolDefaults.wall.thickness);

  const { startX, startZ, endX, endZ, length, hasStart } = drawState;

  return (
    <OptionsRow label="Wall">
      <UnitInput label="Height" meters={h} unit={unit} onChange={(v) => { setH(v); toolDefaults.wall.height = v; }} />
      <UnitInput label="Thick" meters={t} unit={unit} onChange={(v) => { setT(v); toolDefaults.wall.thickness = v; }} />
      {hasStart && (
        <>
          <div className="w-full h-px bg-gray-100 my-1" />
          <div className="text-[10px] text-gray-500 font-medium">Start: {startX.toFixed(2)}, {startZ.toFixed(2)}</div>
          <UnitInput label="Length" meters={length} unit={unit} onChange={(v) => { drawState.override = { type: 'length', value: v }; }} />
          <button
            onClick={() => { drawState.override = { type: 'confirm' }; }}
            className="w-full mt-1 px-2 py-1 text-[11px] font-medium bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Place Wall
          </button>
        </>
      )}
    </OptionsRow>
  );
}

function DoorOptions({ unit }: { unit: UnitSystem }) {
  const [w, setW] = useState(toolDefaults.door.width);
  const [h, setH] = useState(toolDefaults.door.height);

  return (
    <OptionsRow label="Door">
      <UnitInput label="Width" meters={w} unit={unit} onChange={(v) => { setW(v); toolDefaults.door.width = v; }} />
      <UnitInput label="Height" meters={h} unit={unit} onChange={(v) => { setH(v); toolDefaults.door.height = v; }} />
    </OptionsRow>
  );
}

function WindowOptions({ unit }: { unit: UnitSystem }) {
  const [w, setW] = useState(toolDefaults.window.width);
  const [h, setH] = useState(toolDefaults.window.height);
  const [s, setS] = useState(toolDefaults.window.sillHeight);

  return (
    <OptionsRow label="Window">
      <UnitInput label="Width" meters={w} unit={unit} onChange={(v) => { setW(v); toolDefaults.window.width = v; }} />
      <UnitInput label="Height" meters={h} unit={unit} onChange={(v) => { setH(v); toolDefaults.window.height = v; }} />
      <UnitInput label="Sill" meters={s} unit={unit} onChange={(v) => { setS(v); toolDefaults.window.sillHeight = v; }} />
    </OptionsRow>
  );
}

function SlidingDoorOptions({ unit }: { unit: UnitSystem }) {
  const [w, setW] = useState(toolDefaults.slidingDoor.width);
  const [h, setH] = useState(toolDefaults.slidingDoor.height);
  const [p, setP] = useState(toolDefaults.slidingDoor.panels);

  return (
    <OptionsRow label="Sliding Door">
      <UnitInput label="Width" meters={w} unit={unit} onChange={(v) => { setW(v); toolDefaults.slidingDoor.width = v; }} />
      <UnitInput label="Height" meters={h} unit={unit} onChange={(v) => { setH(v); toolDefaults.slidingDoor.height = v; }} />
      <div className="flex items-center gap-1">
        <span className="text-[10px] text-gray-400">Panels</span>
        <input
          type="number"
          value={p}
          min={2}
          max={6}
          step={1}
          onChange={(e) => { const v = parseInt(e.target.value); if (v >= 2 && v <= 6) { setP(v); toolDefaults.slidingDoor.panels = v; } }}
          className="w-12 px-1.5 py-0.5 text-xs border border-gray-200 rounded focus:border-blue-400 focus:outline-none"
        />
      </div>
    </OptionsRow>
  );
}

function RoomOptions({ unit }: { unit: UnitSystem }) {
  const [w, setW] = useState(toolDefaults.room.width);
  const [d, setD] = useState(toolDefaults.room.depth);
  const [h, setH] = useState(toolDefaults.room.height);
  const [t, setT] = useState(toolDefaults.room.thickness);

  return (
    <OptionsRow label="Room">
      <UnitInput label="Width" meters={w} unit={unit} onChange={(v) => { setW(v); toolDefaults.room.width = v; }} />
      <UnitInput label="Depth" meters={d} unit={unit} onChange={(v) => { setD(v); toolDefaults.room.depth = v; }} />
      <UnitInput label="Wall H" meters={h} unit={unit} onChange={(v) => { setH(v); toolDefaults.room.height = v; }} />
      <UnitInput label="Thick" meters={t} unit={unit} onChange={(v) => { setT(v); toolDefaults.room.thickness = v; }} />
    </OptionsRow>
  );
}

function ExtrudeOptions({ unit }: { unit: UnitSystem }) {
  const selectedId = useEditorStore((s) => s.selectedId);
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);

  const selected = objects.find((o) => o.id === selectedId);
  const profile = selected?.type === 'profile' ? selected : null;
  const [h, setH] = useState(profile?.extrudeHeight ?? 1);

  function apply(meters: number) {
    setH(meters);
    if (selectedId && profile) {
      updateObject(selectedId, { extrudeHeight: Math.max(0, meters), closed: true });
    }
  }

  return (
    <OptionsRow label="Extrude">
      <UnitInput label="Height" meters={h} unit={unit} onChange={apply} />
      {selectedId && profile && (
        <button
          onClick={() => apply(h)}
          className="px-2 py-0.5 text-[11px] font-medium bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Apply
        </button>
      )}
    </OptionsRow>
  );
}

function PushPullOptions({ unit }: { unit: UnitSystem }) {
  const selectedId = useEditorStore((s) => s.selectedId);
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);

  const selected = objects.find((o) => o.id === selectedId);
  const [amount, setAmount] = useState(0.5);

  function apply(meters: number) {
    setAmount(meters);
    if (!selectedId || !selected) return;
    if (selected.type === 'profile') {
      updateObject(selectedId, { extrudeHeight: Math.max(0, (selected.extrudeHeight ?? 0) + meters) });
    } else if (selected.type === 'wall') {
      updateObject(selectedId, { height: Math.max(0.1, selected.height + meters) });
    } else if (selected.type === 'box' || selected.type === 'cylinder' || selected.type === 'sphere') {
      const dims = { ...selected.dimensions };
      dims.height = Math.max(0.1, (dims.height ?? 1) + meters);
      updateObject(selectedId, { dimensions: dims });
    }
  }

  return (
    <OptionsRow label="Push/Pull">
      <UnitInput label="Amount" meters={amount} unit={unit} onChange={setAmount} />
      {selectedId && (
        <button
          onClick={() => apply(amount)}
          className="px-2 py-0.5 text-[11px] font-medium bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Apply
        </button>
      )}
    </OptionsRow>
  );
}

// --- Live drawing state shared between tools and the panel ---
export const drawState: {
  tool: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  length: number;
  width: number;
  depth: number;
  radius: number;
  angle: number;
  hasStart: boolean;
  override: null | { type: 'start'; x: number; z: number }
    | { type: 'end'; x: number; z: number }
    | { type: 'length'; value: number }
    | { type: 'width'; value: number }
    | { type: 'depth'; value: number }
    | { type: 'radius'; value: number }
    | { type: 'confirm' };
} = { tool: '', startX: 0, startZ: 0, endX: 0, endZ: 0, length: 0, width: 0, depth: 0, radius: 0, angle: 0, hasStart: false, override: null };

let drawStateListeners: (() => void)[] = [];
export function notifyDrawState() {
  drawStateListeners.forEach((fn) => fn());
}
function useDrawState() {
  const [, setV] = useState(0);
  useEffect(() => {
    const fn = () => setV((v) => v + 1);
    drawStateListeners.push(fn);
    return () => { drawStateListeners = drawStateListeners.filter((f) => f !== fn); };
  }, []);
}

function DrawOptions({ unit }: { unit: UnitSystem }) {
  useDrawState();
  const activeTool = useEditorStore((s) => s.activeTool);

  const { startX, startZ, endX, endZ, length, width, depth, radius, hasStart, tool } = drawState;

  const isLine = activeTool === TOOLS.SIMPLELINE || activeTool === TOOLS.LINE;
  const isRect = activeTool === TOOLS.RECTANGLE;
  const isCircle = activeTool === TOOLS.CIRCLE;
  const isArc = activeTool === TOOLS.ARC;

  function confirm() {
    drawState.override = { type: 'confirm' };
  }

  return (
    <OptionsRow label={isRect ? 'Rectangle' : isCircle ? 'Circle' : isArc ? 'Arc' : 'Line'}>
      <div className="text-[10px] text-gray-500 font-medium">{hasStart ? 'Start' : 'Click to set start'}</div>
      <UnitInput label="X" meters={startX} unit={unit} onChange={(v) => { drawState.override = { type: 'start', x: v, z: startZ }; }} />
      <UnitInput label="Z" meters={startZ} unit={unit} onChange={(v) => { drawState.override = { type: 'start', x: startX, z: v }; }} />

      {hasStart && (
        <>
          <div className="w-full h-px bg-gray-100 my-1" />

          {isLine && (
            <>
              <UnitInput label="End X" meters={endX} unit={unit} onChange={(v) => { drawState.override = { type: 'end', x: v, z: endZ }; }} />
              <UnitInput label="End Z" meters={endZ} unit={unit} onChange={(v) => { drawState.override = { type: 'end', x: endX, z: v }; }} />
              <UnitInput label="Length" meters={length} unit={unit} onChange={(v) => { drawState.override = { type: 'length', value: v }; }} />
            </>
          )}

          {isRect && (
            <>
              <UnitInput label="Width" meters={width} unit={unit} onChange={(v) => { drawState.override = { type: 'width', value: v }; }} />
              <UnitInput label="Depth" meters={depth} unit={unit} onChange={(v) => { drawState.override = { type: 'depth', value: v }; }} />
            </>
          )}

          {(isCircle || isArc) && (
            <UnitInput label="Radius" meters={radius} unit={unit} onChange={(v) => { drawState.override = { type: 'radius', value: v }; }} />
          )}

          <button
            onClick={confirm}
            className="w-full mt-1 px-2 py-1 text-[11px] font-medium bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Confirm
          </button>
        </>
      )}
    </OptionsRow>
  );
}

// --- Offset distance shared with OffsetTool ---
export let offsetDistance = 0.25;

function OffsetOptions({ unit }: { unit: UnitSystem }) {
  const [d, setD] = useState(offsetDistance);

  return (
    <OptionsRow label="Offset">
      <UnitInput label="Distance" meters={d} unit={unit} onChange={(v) => { setD(v); offsetDistance = v; }} />
    </OptionsRow>
  );
}

// --- Shared UI ---

function OptionsRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 bg-[#1e1e1e] border border-[#2e2e2e] rounded-lg shadow-2xl px-4 py-3 flex flex-col gap-2 min-w-[220px]">
      <span className="text-[10px] font-semibold text-[#555] uppercase tracking-widest">{label}</span>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

/** Input that displays in the selected unit but stores/returns meters internally */
function UnitInput({ label, meters, unit, onChange }: {
  label: string;
  meters: number;
  unit: UnitSystem;
  onChange: (meters: number) => void;
}) {
  const displayValue = parseFloat(fromMeters(meters, unit).toFixed(3));
  const step = unit === 'mm' ? 10 : unit === 'cm' ? 1 : unit === 'in' ? 1 : 0.1;

  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] text-[#555] w-12">{label}</span>
      <input
        type="number"
        value={displayValue}
        step={step}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v) && v > 0) onChange(toMeters(v, unit));
        }}
        className="w-20 px-2 py-1 text-xs bg-[#141414] border border-[#2e2e2e] text-[#ccc] rounded focus:border-blue-500 focus:text-white focus:outline-none transition-colors"
      />
      <span className="text-[9px] text-[#444]">{unit}</span>
    </div>
  );
}

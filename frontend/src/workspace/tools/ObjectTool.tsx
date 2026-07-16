'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { getSnapPoint } from '@/engine/snap';
import type { PrimitiveObject } from '@/types';

type PrimitiveType = 'box' | 'cylinder' | 'sphere' | 'plane';

const SHAPES: { type: PrimitiveType; label: string; defaults: Record<string, number> }[] = [
  { type: 'box', label: 'Box', defaults: { width: 1, height: 1, depth: 1 } },
  { type: 'cylinder', label: 'Cylinder', defaults: { radius: 0.5, height: 1, segments: 16 } },
  { type: 'sphere', label: 'Sphere', defaults: { radius: 0.5, segments: 16 } },
  { type: 'plane', label: 'Plane', defaults: { width: 2, height: 2 } },
];

export function ObjectTool() {
  const { camera, gl, scene: threeScene } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const select = useEditorStore((s) => s.select);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [shapeType, setShapeType] = useState<PrimitiveType>('box');
  const [showPositionInput, setShowPositionInput] = useState(false);
  const [inputPos, setInputPos] = useState<[number, number, number]>([0, 0.5, 0]);

  const shapeDef = SHAPES.find((s) => s.type === shapeType)!;

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const snap = getSnapPoint(e.nativeEvent, camera, gl, threeScene, snapEnabled);
    const h = shapeDef.defaults.height ?? shapeDef.defaults.radius ?? 0.5;
    const yOffset = shapeType === 'plane' ? 0.01 : h / 2;
    const position: [number, number, number] = [
      snap.point[0],
      snap.point[1] + yOffset,
      snap.point[2],
    ];
    setInputPos(position);
    setShowPositionInput(true);
  }

  function placeObject(position: [number, number, number]) {
    const obj: PrimitiveObject = {
      id: uuid(),
      type: shapeType,
      name: shapeDef.label,
      position,
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      dimensions: { ...shapeDef.defaults },
      visible: true,
      locked: false,
    };
    addObject(obj);
    select(obj.id);
    setShowPositionInput(false);
  }

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        onPointerDown={handlePointerDown}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      <Html center position={[0, 4, 0]} style={{ pointerEvents: 'auto' }}>
        <div className="flex flex-col items-center gap-2">
          <div className="flex gap-1 bg-[#1e1e1e] border border-[#3e3e3e] rounded-lg shadow-lg p-1.5">
            {SHAPES.map((s) => (
              <button
                key={s.type}
                onClick={() => setShapeType(s.type)}
                className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  shapeType === s.type
                    ? 'bg-blue-500 text-white'
                    : 'text-[#ccc] hover:bg-[#333]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          {showPositionInput ? (
            <div className="bg-[#1e1e1e] border border-[#3e3e3e] rounded-lg shadow-lg p-3 min-w-[260px]">
              <div className="text-[10px] text-[#888] mb-2">Adjust position, then click Place</div>
              <div className="flex gap-2 mb-2">
                <PosInput label="X" value={inputPos[0]} onChange={(v) => setInputPos([v, inputPos[1], inputPos[2]])} />
                <PosInput label="Y" value={inputPos[1]} onChange={(v) => setInputPos([inputPos[0], v, inputPos[2]])} />
                <PosInput label="Z" value={inputPos[2]} onChange={(v) => setInputPos([inputPos[0], inputPos[1], v])} />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => placeObject(inputPos)}
                  className="flex-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded font-medium"
                >
                  Place ✓
                </button>
                <button
                  onClick={() => setShowPositionInput(false)}
                  className="px-3 py-1.5 bg-[#333] hover:bg-[#444] text-[#ccc] text-xs rounded"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center text-[10px] text-[#888]">Click on ground to place</div>
          )}
        </div>
      </Html>
    </>
  );
}

function PosInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(value.toFixed(2));

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    setText(e.target.value);
    const parsed = parseFloat(e.target.value);
    if (!isNaN(parsed)) onChange(parsed);
  }

  function handleFocus(e: React.FocusEvent<HTMLInputElement>) {
    e.target.select();
    setText(value.toFixed(2));
  }

  return (
    <div className="flex-1">
      <div className="text-[9px] text-[#666] mb-0.5">{label}</div>
      <input
        type="text"
        value={text}
        onChange={handleChange}
        onFocus={handleFocus}
        onKeyDown={(e) => { if (e.key === 'Enter') onChange(parseFloat(text) || 0); }}
        className="w-full px-1.5 py-1 text-[11px] bg-[#141414] border border-[#2e2e2e] text-[#ccc] rounded outline-none focus:border-blue-500 focus:text-white"
      />
    </div>
  );
}

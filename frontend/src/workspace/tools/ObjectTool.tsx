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
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [shapeType, setShapeType] = useState<PrimitiveType>('box');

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

      {/* Shape picker overlay - fixed at top of viewport */}
      <Html center position={[0, 4, 0]} style={{ pointerEvents: 'auto' }}>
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
        <div className="text-center text-[10px] text-[#888] mt-1">Click on ground to place</div>
      </Html>
    </>
  );
}

'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { OpeningObject, WallObject } from '@/types';

interface Props {
  data: OpeningObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function OpeningMesh({ data, isSelected, onSelect }: Props) {
  const objects = useEditorStore((s) => s.scene.objects);
  const wall = objects.find((o) => o.id === data.wallId) as WallObject | undefined;

  const { position, rotation, thickness } = useMemo(() => {
    if (!wall) return { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], thickness: 0.15 };

    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const angle = Math.atan2(dz, dx);

    const x = wall.start[0] + dx * data.t;
    const z = wall.start[1] + dz * data.t;
    const y = data.sillHeight + data.height / 2;

    return {
      position: [x, y, z] as [number, number, number],
      rotation: [0, -angle, 0] as [number, number, number],
      thickness: wall.thickness,
    };
  }, [wall, data.t, data.sillHeight, data.height]);

  if (!wall) return null;

  if (data.type === 'sliding-door') {
    return (
      <SlidingDoorMesh
        position={position}
        rotation={rotation}
        width={data.width}
        height={data.height}
        thickness={thickness}
        panels={data.panels || 2}
        isSelected={isSelected}
        onSelect={onSelect}
        objectId={data.id}
      />
    );
  }

  // Regular door/window
  const isDoor = data.type === 'door';

  return (
    <mesh
      position={position}
      rotation={rotation}
      userData={{ objectId: data.id }}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
    >
      <boxGeometry args={[data.width, data.height, thickness + 0.02]} />
      <meshStandardMaterial
        color={isSelected ? '#60a5fa' : isDoor ? '#8B4513' : '#87CEEB'}
        transparent
        opacity={isSelected ? 0.7 : 0.6}
      />
    </mesh>
  );
}

function SlidingDoorMesh({ position, rotation, width, height, thickness, panels, isSelected, onSelect, objectId }: {
  position: [number, number, number];
  rotation: [number, number, number];
  width: number;
  height: number;
  thickness: number;
  panels: number;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
  objectId: string;
}) {
  const panelWidth = width / panels;
  const frameThick = 0.03;
  const glassOpacity = 0.3;

  return (
    <group position={position} rotation={rotation} userData={{ objectId }}>
      {/* Frame */}
      <mesh
        onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
        userData={{ objectId }}
      >
        <boxGeometry args={[width, height, thickness + 0.02]} />
        <meshStandardMaterial color={isSelected ? '#60a5fa' : '#1a1a1a'} transparent opacity={0.15} />
      </mesh>

      {/* Panels */}
      {Array.from({ length: panels }).map((_, i) => {
        const x = -width / 2 + panelWidth / 2 + i * panelWidth;
        return (
          <group key={i} position={[x, 0, 0]}>
            {/* Glass */}
            <mesh>
              <boxGeometry args={[panelWidth - frameThick * 2, height - frameThick * 2, 0.01]} />
              <meshStandardMaterial color={isSelected ? '#93c5fd' : '#b0d4f1'} transparent opacity={glassOpacity} />
            </mesh>

            {/* Frame border — top */}
            <mesh position={[0, height / 2 - frameThick / 2, 0]}>
              <boxGeometry args={[panelWidth, frameThick, frameThick]} />
              <meshStandardMaterial color={isSelected ? '#60a5fa' : '#333333'} />
            </mesh>
            {/* Frame border — bottom */}
            <mesh position={[0, -height / 2 + frameThick / 2, 0]}>
              <boxGeometry args={[panelWidth, frameThick, frameThick]} />
              <meshStandardMaterial color={isSelected ? '#60a5fa' : '#333333'} />
            </mesh>
            {/* Frame border — left */}
            <mesh position={[-panelWidth / 2 + frameThick / 2, 0, 0]}>
              <boxGeometry args={[frameThick, height, frameThick]} />
              <meshStandardMaterial color={isSelected ? '#60a5fa' : '#333333'} />
            </mesh>
            {/* Frame border — right */}
            <mesh position={[panelWidth / 2 - frameThick / 2, 0, 0]}>
              <boxGeometry args={[frameThick, height, frameThick]} />
              <meshStandardMaterial color={isSelected ? '#60a5fa' : '#333333'} />
            </mesh>
          </group>
        );
      })}

      {/* Track rail — top */}
      <mesh position={[0, height / 2 + 0.02, 0]}>
        <boxGeometry args={[width, 0.03, frameThick * 2]} />
        <meshStandardMaterial color="#555555" />
      </mesh>
      {/* Track rail — bottom */}
      <mesh position={[0, -height / 2 - 0.02, 0]}>
        <boxGeometry args={[width, 0.03, frameThick * 2]} />
        <meshStandardMaterial color="#555555" />
      </mesh>
    </group>
  );
}

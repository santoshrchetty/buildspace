'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { FloorObject } from '@/types';

interface Props {
  data: FloorObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function FloorMesh({ data, isSelected, onSelect }: Props) {
  const { position, rotation, points } = data;
  const materials = useEditorStore((s) => s.scene.materials);
  const matDef = materials.find((m) => m.id === data.materialId);

  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    if (points.length < 3) return new THREE.PlaneGeometry(1, 1);
    shape.moveTo(points[0][0], -points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], -points[i][1]);
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [points]);

  return (
    <mesh
      position={position}
      rotation={[rotation[0] - Math.PI / 2, rotation[1], rotation[2]]}
      geometry={geometry}
      userData={{ objectId: data.id }}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
    >
      <meshStandardMaterial
        color={isSelected ? '#4f9eff' : (matDef?.color ?? '#fafaf8')}
        roughness={matDef?.roughness ?? 0.8}
        metalness={matDef?.metalness ?? 0}
        transparent={true}
        opacity={isSelected ? 0.55 : (matDef?.opacity ?? 0.55)}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

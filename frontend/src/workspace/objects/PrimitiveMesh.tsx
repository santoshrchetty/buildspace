'use client';

import { useRef, useState, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { useEditorStore } from '@/store';
import { useMode } from '@/modes';
import type { PrimitiveObject } from '@/types';

interface Props {
  data: PrimitiveObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function PrimitiveMesh({ data, isSelected, onSelect }: Props) {
  const { position, rotation, scale, dimensions } = data;
  const { currentMode } = useMode();
  const materials = useEditorStore((s) => s.scene.materials);
  const matDef = materials.find((m) => m.id === data.materialId);
  const meshRef = useRef<any>(null);
  const [bouncing, setBouncing] = useState(false);
  const bounceTime = useRef(0);
  const isPreschool = currentMode === 'preschool';

  // Trigger bounce on mount (new object placed)
  useEffect(() => {
    if (isPreschool) {
      setBouncing(true);
      bounceTime.current = 0;
    }
  }, []);

  // Bounce animation
  useFrame((_, delta) => {
    if (!bouncing || !meshRef.current) return;
    bounceTime.current += delta;
    const t = bounceTime.current;
    if (t > 0.5) {
      setBouncing(false);
      meshRef.current.scale.set(scale[0], scale[1], scale[2]);
      return;
    }
    // Elastic bounce: overshoot then settle
    const progress = t / 0.5;
    const bounce = 1 + Math.sin(progress * Math.PI * 3) * (1 - progress) * 0.3;
    meshRef.current.scale.set(scale[0] * bounce, scale[1] * bounce, scale[2] * bounce);
  });

  // Determine color: matDef > default color per mode
  const baseColor = matDef?.color ?? (isPreschool ? '#FFD54F' : '#cccccc');
  const materialColor = isSelected && !isPreschool ? '#4f9eff' : baseColor;

  return (
    <mesh
      ref={meshRef}
      position={position}
      rotation={rotation}
      scale={scale}
      userData={{ objectId: data.id }}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
    >
      {renderGeometry(data.type, dimensions, isPreschool)}
      <meshStandardMaterial
        color={materialColor}
        roughness={matDef?.roughness ?? (isPreschool ? 0.8 : 0.5)}
        metalness={matDef?.metalness ?? 0}
        transparent={isSelected || (matDef?.opacity ?? 1) < 1}
        opacity={isSelected ? 0.85 : (matDef?.opacity ?? 1)}
      />
    </mesh>
  );
}

function renderGeometry(type: PrimitiveObject['type'], dim: Record<string, number>, rounded = false) {
  // Use higher segments for preschool (rounder, toy-like)
  const segs = rounded ? 64 : 32;
  switch (type) {
    case 'box':
      return <boxGeometry args={[dim.width ?? 1, dim.height ?? 1, dim.depth ?? 1]} />;
    case 'sphere':
      return <sphereGeometry args={[dim.radius ?? 0.5, segs, segs]} />;
    case 'cylinder':
      return <cylinderGeometry args={[dim.radius ?? 0.5, dim.radius ?? 0.5, dim.height ?? 1, segs]} />;
    case 'plane':
      return <planeGeometry args={[dim.width ?? 1, dim.height ?? 1]} />;
  }
}

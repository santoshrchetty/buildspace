'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { CSGObject } from '@/types';

interface Props {
  data: CSGObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function CSGMesh({ data, isSelected, onSelect }: Props) {
  const materials = useEditorStore((s) => s.scene.materials);
  const matDef = materials.find((m) => m.id === data.materialId);

  const geometry = useMemo(() => {
    if (!data.vertices || data.vertices.length < 9) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(data.vertices, 3));
    if (data.normals && data.normals.length === data.vertices.length) {
      geom.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
    } else {
      geom.computeVertexNormals();
    }
    geom.computeBoundingSphere();
    geom.computeBoundingBox();
    return geom;
  }, [data.vertices, data.normals]);

  if (!geometry) return null;

  return (
    <mesh
      geometry={geometry}
      position={data.position}
      rotation={data.rotation}
      scale={data.scale}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
      userData={{ objectId: data.id }}
    >
      <meshStandardMaterial
        color={isSelected ? '#60a5fa' : (matDef?.color ?? '#dde3ec')}
        roughness={matDef?.roughness ?? 0.5}
        metalness={matDef?.metalness ?? 0}
        transparent={true}
        opacity={isSelected ? 0.55 : (matDef?.opacity ?? 0.6)}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

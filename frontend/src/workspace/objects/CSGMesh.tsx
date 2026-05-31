'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import type { CSGObject } from '@/types';

interface Props {
  data: CSGObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function CSGMesh({ data, isSelected, onSelect }: Props) {
  const geometry = useMemo(() => {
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
        color={isSelected ? '#60a5fa' : '#94a3b8'}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

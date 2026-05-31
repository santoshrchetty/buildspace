'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { WallObject, OpeningObject } from '@/types';
import { csgSubtract } from '@/engine/csg';

interface Props {
  data: WallObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function WallMesh({ data, isSelected, onSelect }: Props) {
  const { start, end, height, thickness } = data;
  const objects = useEditorStore((s) => s.scene.objects);

  // Find openings belonging to this wall
  const openings = objects.filter(
    (o): o is OpeningObject => (o.type === 'door' || o.type === 'window' || o.type === 'sliding-door') && (o as OpeningObject).wallId === data.id
  );

  const { geometry, midX, midZ, angle } = useMemo(() => {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const length = Math.sqrt(dx * dx + dz * dz);
    const mx = (start[0] + end[0]) / 2;
    const mz = (start[1] + end[1]) / 2;
    const a = Math.atan2(dz, dx);

    if (openings.length === 0) {
      return {
        geometry: new THREE.BoxGeometry(length, height, thickness),
        midX: mx,
        midZ: mz,
        angle: a,
      };
    }

    // Build wall geometry with openings subtracted
    const wallGeom = new THREE.BoxGeometry(length, height, thickness);
    const wallMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(1, 1, 1)
    );

    let resultGeom: THREE.BufferGeometry = wallGeom;

    for (const opening of openings) {
      // Opening position relative to wall center in wall-local space
      const localX = (opening.t - 0.5) * length;
      const localY = opening.sillHeight + opening.height / 2 - height / 2;

      const openingGeom = new THREE.BoxGeometry(opening.width, opening.height, thickness + 0.1);
      const openingMatrix = new THREE.Matrix4().compose(
        new THREE.Vector3(localX, localY, 0),
        new THREE.Quaternion(),
        new THREE.Vector3(1, 1, 1)
      );

      try {
        resultGeom = csgSubtract(resultGeom, wallMatrix, openingGeom, openingMatrix);
      } catch {
        // If CSG fails, keep previous geometry
      }
    }

    return { geometry: resultGeom, midX: mx, midZ: mz, angle: a };
  }, [start, end, height, thickness, openings]);

  return (
    <mesh
      position={[midX, height / 2, midZ]}
      rotation={[0, -angle, 0]}
      geometry={geometry}
      userData={{ objectId: data.id }}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
    >
      <meshStandardMaterial
        color={isSelected ? '#4f9eff' : '#e0e0e0'}
        transparent={isSelected}
        opacity={isSelected ? 0.85 : 1}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

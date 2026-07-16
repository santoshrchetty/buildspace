'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { WallObject, OpeningObject } from '@/types';
import { bvhSubtract as csgSubtract } from '@/engine/bvhCsg';
import { computeWallTrim } from '@/engine/wallJunctions';

interface Props {
  data: WallObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function WallMesh({ data, isSelected, onSelect }: Props) {
  const { start, end, height, thickness } = data;
  const objects = useEditorStore((s) => s.scene.objects);
  const junctions = useEditorStore((s) => s.junctions);
  const materials = useEditorStore((s) => s.scene.materials);
  const matDef = materials.find((m) => m.id === data.materialId);

  const openings = objects.filter(
    (o): o is OpeningObject =>
      (o.type === 'door' || o.type === 'window' || o.type === 'sliding-door') &&
      (o as OpeningObject).wallId === data.id
  );

  const walls = useMemo(
    () => objects.filter((o): o is WallObject => o.type === 'wall'),
    [objects]
  );

  const { geometry, midX, midZ, angle } = useMemo(() => {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    const fullLength = Math.sqrt(dx * dx + dz * dz);
    if (fullLength < 0.001) {
      return { geometry: new THREE.BoxGeometry(0.01, height, thickness), midX: start[0], midZ: start[1], angle: 0 };
    }
    const a = Math.atan2(dz, dx);

    // --- Junction-aware trimming ---
    // Find all junctions this wall participates in
    const myJunctions = junctions.filter(j => j.wallIds.includes(data.id));

    let trimStart = 0;
    let trimEnd = 0;

    for (const junc of myJunctions) {
      if (junc.type !== 'CORNER' && junc.type !== 'T') continue;
      const { trimStart: ts, trimEnd: te } = computeWallTrim(data, junc, walls);
      trimStart = Math.max(trimStart, ts);
      trimEnd = Math.max(trimEnd, te);
    }

    // Clamp so trimming never exceeds half the wall length
    const maxTrim = fullLength * 0.45;
    trimStart = Math.min(trimStart, maxTrim);
    trimEnd = Math.min(trimEnd, maxTrim);

    const length = Math.max(0.01, fullLength - trimStart - trimEnd);

    // Offset the midpoint to account for trimming
    const nx = dx / fullLength;
    const nz = dz / fullLength;
    const trimmedMidX = (start[0] + nx * trimStart + end[0] - nx * trimEnd) / 2;
    const trimmedMidZ = (start[1] + nz * trimStart + end[1] - nz * trimEnd) / 2;

    if (openings.length === 0) {
      return {
        geometry: new THREE.BoxGeometry(length, height, thickness),
        midX: trimmedMidX,
        midZ: trimmedMidZ,
        angle: a,
      };
    }

    // Build wall geometry with openings subtracted
    const wallGeom = new THREE.BoxGeometry(length, height, thickness);
    const wallMatrix = new THREE.Matrix4();
    let resultGeom: THREE.BufferGeometry = wallGeom;

    for (const opening of openings) {
      // Opening t is along the full wall — remap to trimmed wall local space
      const globalX = start[0] + nx * (opening.t * fullLength);
      const globalZ = start[1] + nz * (opening.t * fullLength);
      const trimmedStartX = start[0] + nx * trimStart;
      const trimmedStartZ = start[1] + nz * trimStart;
      const localX = ((globalX - trimmedStartX) * nx + (globalZ - trimmedStartZ) * nz) - length / 2;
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
        // CSG fail — keep previous geometry
      }
    }

    return { geometry: resultGeom, midX: trimmedMidX, midZ: trimmedMidZ, angle: a };
  }, [start, end, height, thickness, openings, junctions, walls, data]);

  return (
    <mesh
      position={[midX, height / 2, midZ]}
      rotation={[0, -angle, 0]}
      geometry={geometry}
      userData={{ objectId: data.id }}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
    >
      <meshStandardMaterial
        color={isSelected ? '#4f9eff' : matDef?.color ?? '#e0e0e0'}
        roughness={matDef?.roughness ?? 0.8}
        metalness={matDef?.metalness ?? 0}
        transparent={isSelected || (matDef?.opacity ?? 1) < 1}
        opacity={isSelected ? 0.85 : (matDef?.opacity ?? 1)}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import * as THREE from 'three';
import type { WallObject, FloorObject, PrimitiveObject, ProfileObject, CSGObject, OpeningObject, GroupObject } from '@/types';
import { WallMesh } from './objects/WallMesh';
import { PrimitiveMesh } from './objects/PrimitiveMesh';
import { FloorMesh } from './objects/FloorMesh';
import { ProfileMesh } from './objects/ProfileMesh';
import { CSGMesh } from './objects/CSGMesh';
import { OpeningMesh } from './objects/OpeningMesh';
import { EmojiSprite } from './objects/EmojiSprite';

export function SceneObjects() {
  const objects = useEditorStore((s) => s.scene.objects);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const select = useEditorStore((s) => s.select);
  const selectMultiple = useEditorStore((s) => s.selectMultiple);
  const activeTool = useEditorStore((s) => s.activeTool);

  return (
    <>
      {objects.map((obj) => {
        if (!obj.visible) return null;
        const isSelected = selectedIds.includes(obj.id);
        const onSelect = (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => {
          // Allow selection from any tool
          if (evt && (evt.ctrlKey || evt.metaKey)) {
            if (isSelected) {
              selectMultiple(selectedIds.filter((id) => id !== obj.id));
            } else {
              selectMultiple([...selectedIds, obj.id]);
            }
          } else {
            select(obj.id);
          }
        };

        switch (obj.type) {
          case 'wall':
            return <WallMesh key={obj.id} data={obj as WallObject} isSelected={isSelected} onSelect={onSelect} />;
          case 'floor':
            return <FloorMesh key={obj.id} data={obj as FloorObject} isSelected={isSelected} onSelect={onSelect} />;
          case 'box':
          case 'cylinder':
          case 'sphere':
          case 'plane':
            if ((obj as any).emoji) {
              return <EmojiSprite key={obj.id} emoji={(obj as any).emoji} position={obj.position} size={(obj as any).spriteSize || 1} objectId={obj.id} isSelected={isSelected} onSelect={onSelect} />;
            }
            return <PrimitiveMesh key={obj.id} data={obj as PrimitiveObject} isSelected={isSelected} onSelect={onSelect} />;
          case 'profile':
            return <ProfileMesh key={obj.id} data={obj as ProfileObject} isSelected={isSelected} onSelect={onSelect} />;
          case 'csg':
            return <CSGMesh key={obj.id} data={obj as CSGObject} isSelected={isSelected} onSelect={onSelect} />;
          case 'door':
          case 'window':
          case 'sliding-door':
            return <OpeningMesh key={obj.id} data={obj as OpeningObject} isSelected={isSelected} onSelect={onSelect} />;
          case 'group':
            // Groups have no geometry — children are rendered independently
            return null;
        }
      })}

      {/* Selection outlines */}
      {selectedIds.map((id) => (
        <SelectionOutline key={`outline-${id}`} objectId={id} />
      ))}
    </>
  );
}

/** Renders a highlight overlay on selected objects */
function SelectionOutline({ objectId }: { objectId: string }) {
  const { scene: threeScene } = useThree();
  const [meshRef, setMeshRef] = useState<THREE.Mesh | null>(null);
  const objects = useEditorStore((s) => s.scene.objects);
  const obj = objects.find((o) => o.id === objectId);
  const posKey = obj ? obj.position.join(',') : '';

  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      let found: THREE.Mesh | null = null;
      threeScene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && child.userData?.objectId === objectId) {
          found = child as THREE.Mesh;
        }
      });
      setMeshRef(found);
    });
    return () => cancelAnimationFrame(timer);
  }, [objectId, threeScene, posKey]);

  if (!meshRef) return null;

  return (
    <mesh
      geometry={meshRef.geometry}
      position={meshRef.position}
      rotation={meshRef.rotation}
      scale={meshRef.scale}
      renderOrder={999}
    >
      <meshBasicMaterial color="#ef4444" transparent opacity={0.2} depthTest={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

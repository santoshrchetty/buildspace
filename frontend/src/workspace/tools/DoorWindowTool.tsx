'use client';

import { useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { toolDefaults } from '@/components/ToolOptions';
import type { WallObject, OpeningObject } from '@/types';

interface Props {
  mode: 'door' | 'window' | 'sliding-door';
}

export function DoorWindowTool({ mode }: Props) {
  const { camera, gl, scene: threeScene } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const raycaster = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();

    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);

    // Try to hit a wall mesh
    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.userData?.objectId) {
        const obj = objects.find((o) => o.id === child.userData.objectId);
        if (obj?.type === 'wall') meshes.push(child);
      }
    });

    const hits = raycaster.current.intersectObjects(meshes, false);
    if (hits.length === 0) {
      // Fallback: find nearest wall via ground plane
      const groundHit = new THREE.Vector3();
      if (!raycaster.current.ray.intersectPlane(planeRef.current, groundHit)) return;
      const clickPt: [number, number] = [groundHit.x, groundHit.z];
      const wall = findNearestWall(clickPt, objects);
      if (wall) placeOpening(wall, clickPt);
      return;
    }

    const wallId = hits[0].object.userData.objectId;
    const wall = objects.find((o) => o.id === wallId) as WallObject | undefined;
    if (!wall) return;

    // Get hit point on ground plane for t calculation
    const hitPoint = hits[0].point;
    placeOpening(wall, [hitPoint.x, hitPoint.z]);
  }

  function placeOpening(wall: WallObject, clickPt: [number, number]) {
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.01) return;

    // Project click onto wall to get t
    const t = ((clickPt[0] - wall.start[0]) * dx + (clickPt[1] - wall.start[1]) * dz) / (len * len);
    const clampedT = Math.max(0.1, Math.min(0.9, t));

    const defaults = mode === 'sliding-door' ? toolDefaults.slidingDoor : toolDefaults[mode];
    const opening: OpeningObject = {
      id: uuid(),
      type: mode,
      name: mode === 'door' ? 'Door' : mode === 'sliding-door' ? 'Sliding Door' : 'Window',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      wallId: wall.id,
      t: clampedT,
      width: defaults.width,
      height: defaults.height,
      sillHeight: defaults.sillHeight,
      panels: mode === 'sliding-door' ? (toolDefaults.slidingDoor.panels || 2) : undefined,
      visible: true,
      locked: false,
    };
    addObject(opening);
  }

  const label = mode === 'door' ? 'Door' : mode === 'sliding-door' ? 'Sliding Door' : 'Window';

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
        onPointerDown={handlePointerDown}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          Click on a wall to place a {label.toLowerCase()}
        </div>
      </Html>
    </>
  );
}

function findNearestWall(pt: [number, number], objects: any[]): WallObject | null {
  let best: WallObject | null = null;
  let bestDist = 1.0;

  for (const obj of objects) {
    if (obj.type !== 'wall') continue;
    const wall = obj as WallObject;
    const d = ptSegDist(pt, wall.start, wall.end);
    if (d < bestDist) { bestDist = d; best = wall; }
  }
  return best;
}

function ptSegDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return Math.sqrt((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  const proj: [number, number] = [a[0] + dx * t, a[1] + dy * t];
  return Math.sqrt((p[0] - proj[0]) ** 2 + (p[1] - proj[1]) ** 2);
}

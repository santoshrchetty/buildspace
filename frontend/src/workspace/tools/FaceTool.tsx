'use client';

import { useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { usePlaneStore } from '@/store/planeStore';
import { EDITOR } from '@/constants';
import { findEnclosingFace } from '@/engine/faceFinder';
import { planeFromType, worldToUV, uvToWorld } from '@/engine/sketchPlane';
import type { ProfileObject } from '@/types';

export function FaceTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const { planeType, offset } = usePlaneStore();
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);

    const hit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, hit)) return;

    let x = hit.x, z = hit.z;
    if (snapEnabled) {
      x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
    }

    const sketchPlane = planeFromType(planeType, offset);
    const seedWorld: [number, number, number] = [x, hit.y, z];
    const result = findEnclosingFace(objects, seedWorld, sketchPlane);
    if (!result || result.world.length < 3) return;

    // Store as world-coordinate profile
    const verts = result.world;
    const cx = verts.reduce((s, p) => s + p[0], 0) / verts.length;
    const cy = verts.reduce((s, p) => s + p[1], 0) / verts.length;
    const cz2 = verts.reduce((s, p) => s + p[2], 0) / verts.length;

    // UV-relative points for legacy compat
    const centerUV = worldToUV([cx, cy, cz2], sketchPlane);
    const relPoints: [number, number][] = result.uv.map(p => [p[0] - centerUV[0], p[1] - centerUV[1]]);

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'polygon',
      name: 'Face',
      position: [cx, cy, cz2],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points: relPoints,
      verticesWorld: verts,
      plane: sketchPlane,
      closed: true,
      extrudeHeight: 0,
      visible: true,
      locked: false,
    };
    addObject(obj);
  }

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
          Click inside a closed region to create a face. Then use Extrude to pull it into 3D.
        </div>
      </Html>
    </>
  );
}

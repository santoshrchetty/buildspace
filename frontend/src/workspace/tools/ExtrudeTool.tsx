'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import type { ProfileObject } from '@/types';

export function ExtrudeTool() {
  const { camera, gl, scene: threeScene } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const raycaster = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  const [targetId, setTargetId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [startY, setStartY] = useState(0);
  const [height, setHeight] = useState(0);

  const profiles = objects.filter((o): o is ProfileObject => o.type === 'profile');

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();

    // First try mesh raycast (works for closed shapes with area)
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);

    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.userData?.objectId) {
        const obj = objects.find((o) => o.id === child.userData.objectId);
        if (obj?.type === 'profile') meshes.push(child);
      }
    });

    const hits = raycaster.current.intersectObjects(meshes, false);
    let foundId: string | null = null;

    if (hits.length > 0) {
      foundId = hits[0].object.userData.objectId;
    } else {
      // Fallback: proximity-based detection for open lines
      const groundHit = new THREE.Vector3();
      if (raycaster.current.ray.intersectPlane(planeRef.current, groundHit)) {
        const clickPt: [number, number] = [groundHit.x, groundHit.z];
        let minDist = 0.5;
        for (const p of profiles) {
          if (!p.points || p.points.length < 2) continue;
          for (let i = 0; i < p.points.length - 1; i++) {
            const a: [number, number] = [p.points[i][0] + p.position[0], p.points[i][1] + p.position[2]];
            const b: [number, number] = [p.points[i + 1][0] + p.position[0], p.points[i + 1][1] + p.position[2]];
            const d = ptSegDist(clickPt, a, b);
            if (d < minDist) { minDist = d; foundId = p.id; }
          }
        }
      }
    }

    if (!foundId) return;

    // Auto-close open polylines before extruding
    const profile = profiles.find((p) => p.id === foundId);
    if (profile && !profile.closed && profile.points && profile.points.length >= 2) {
      updateObject(foundId, { closed: true });
    }

    setTargetId(foundId);
    setStartY(e.nativeEvent.clientY);
    setDragging(true);
    setHeight(profile?.extrudeHeight ?? 0);
  }

  useEffect(() => {
    if (!dragging || !targetId) return;

    function onMove(e: PointerEvent) {
      const delta = (startY - e.clientY) * 0.02;
      const snapped = Math.max(0.01, Math.round(delta / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT);
      setHeight(snapped);
      // Live update so the extrusion is visible while dragging
      updateObject(targetId!, { extrudeHeight: snapped });
    }

    function onUp() {
      if (targetId && height <= 0.01) {
        // If released with no height, revert to flat
        updateObject(targetId, { extrudeHeight: 0 });
      }
      setDragging(false);
      setTargetId(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, targetId, startY, height, updateObject]);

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
          {dragging
            ? `Height: ${height.toFixed(2)}m — release to confirm`
            : 'Click a shape and drag up to extrude. Open lines will be auto-closed.'}
        </div>
      </Html>
    </>
  );
}

function ptSegDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-10) return Math.sqrt((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
  const proj: [number, number] = [a[0] + dx * t, a[1] + dz * t];
  return Math.sqrt((p[0] - proj[0]) ** 2 + (p[1] - proj[1]) ** 2);
}

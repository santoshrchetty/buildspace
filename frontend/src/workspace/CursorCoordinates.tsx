'use client';

import { useState, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { useMode } from '@/modes';

// Tools that need coordinate display
const COORD_TOOLS = [
  TOOLS.WALL, TOOLS.LINE, TOOLS.SIMPLELINE, TOOLS.ARC, TOOLS.CIRCLE,
  TOOLS.RECTANGLE, TOOLS.FLOOR, TOOLS.OBJECT, TOOLS.ROOM,
  TOOLS.MOVE, TOOLS.COPY,
  TOOLS.EXTRUDE, TOOLS.PUSHPULL, TOOLS.PUSH,
  TOOLS.TRIM, TOOLS.FILLET, TOOLS.CHAMFER,
];

export function CursorCoordinates() {
  const { camera, gl, scene: threeScene } = useThree();
  const { currentMode } = useMode();
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectedId = useEditorStore((s) => s.selectedId);
  const [coords, setCoords] = useState<[number, number, number] | null>(null);
  const pointer = useRef(new THREE.Vector2(-999, -999));
  const raycaster = useRef(new THREE.Raycaster());
  const plane = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  // Only show for placement tools OR move/copy with selected object
  const shouldShow = currentMode !== 'preschool' && (
    COORD_TOOLS.includes(activeTool as any) &&
    (activeTool !== TOOLS.MOVE && activeTool !== TOOLS.COPY || selectedId)
  );

  useEffect(() => {
    const canvas = gl.domElement;
    function onMove(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      pointer.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }
    canvas.addEventListener('pointermove', onMove);
    return () => canvas.removeEventListener('pointermove', onMove);
  }, [gl]);

  useFrame(() => {
    if (!shouldShow) return;
    raycaster.current.setFromCamera(pointer.current, camera);
    
    // First try to hit objects in scene
    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.userData?.objectId) meshes.push(child);
    });
    
    const hits = raycaster.current.intersectObjects(meshes, false);
    if (hits.length > 0) {
      const p = hits[0].point;
      setCoords([
        Math.round(p.x * 100) / 100,
        Math.round(p.z * 100) / 100,  // world Y = Three.js Z
        Math.round(p.y * 100) / 100,  // world Z = Three.js Y
      ]);
      return;
    }
    
    // Fallback to ground plane
    const hit = new THREE.Vector3();
    if (raycaster.current.ray.intersectPlane(plane.current, hit)) {
      setCoords([
        Math.round(hit.x * 100) / 100,
        Math.round(hit.z * 100) / 100,  // world Y = Three.js Z
        0,
      ]);
    }
  });

  if (!shouldShow || !coords) return null;

  return (
    <Html position={[coords[0], coords[1] + 0.02, coords[2]]} center style={{ pointerEvents: 'none' }}>
      <div className="bg-white/90 border border-[#d0d0d0] text-[#333] text-[10px] font-mono px-2 py-0.5 rounded shadow-sm whitespace-nowrap translate-y-5">
        x:{coords[0].toFixed(2)} y:{coords[1].toFixed(2)} z:{coords[2].toFixed(2)}
      </div>
    </Html>
  );
}

'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { snapTo2D } from '@/engine/endpointSnap';
import { toolDefaults } from '@/components/ToolOptions';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import type { WallObject, FloorObject } from '@/types';

const CLOSE_THRESHOLD = 0.4;

export function RoomTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [corners, setCorners] = useState<[number, number][]>([]);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [showPrompt, setShowPrompt] = useState(true);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setCorners([]); setPreview(null); }
      if (e.key === 'Enter' && corners.length >= 3) createRoom();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [corners]);

  function getGroundPoint(e: PointerEvent): [number, number] | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, hit)) return null;
    let x = hit.x, z = hit.z;
    if (snapEnabled) {
      x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      const snap = snapTo2D([x, z], objects);
      if (snap) return snap.point;
    }
    return [x, z];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    // If no corners yet, place a rectangular room using width/depth from toolDefaults
    if (corners.length === 0 && e.nativeEvent.shiftKey) {
      // Shift+click = instant rectangular room at click point
      const w = toolDefaults.room.width;
      const d = toolDefaults.room.depth;
      const rectCorners: [number, number][] = [
        [pt[0], pt[1]],
        [pt[0] + w, pt[1]],
        [pt[0] + w, pt[1] + d],
        [pt[0], pt[1] + d],
      ];
      createRoomFromCorners(rectCorners);
      return;
    }

    // Close if clicking near first corner
    if (corners.length >= 3) {
      const dx = pt[0] - corners[0][0];
      const dz = pt[1] - corners[0][1];
      if (Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD) {
        createRoom();
        return;
      }
    }

    setCorners([...corners, pt]);
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const pt = getGroundPoint(e.nativeEvent);
    if (pt) setPreview(pt);
  }

  function createRoom() {
    if (corners.length < 3) return;
    createRoomFromCorners(corners);
    setCorners([]);
    setPreview(null);
    setShowPrompt(true);
  }

  function createRoomFromCorners(pts: [number, number][]) {
    for (let i = 0; i < pts.length; i++) {
      const next = (i + 1) % pts.length;
      const wall: WallObject = {
        id: uuid(),
        type: 'wall',
        name: `Wall ${i + 1}`,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        start: pts[i],
        end: pts[next],
        height: toolDefaults.room.height,
        thickness: toolDefaults.room.thickness,
        visible: true,
        locked: false,
      };
      addObject(wall);
    }

    const floor: FloorObject = {
      id: uuid(),
      type: 'floor',
      name: 'Floor',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points: pts,
      visible: true,
      locked: false,
    };
    addObject(floor);
  }

  // Preview lines
  const linePoints: [number, number, number][] = corners.map((p) => [p[0], 0.02, p[1]]);
  if (preview && corners.length > 0) linePoints.push([preview[0], 0.02, preview[1]]);

  return (
    <>
      {showPrompt && corners.length === 0 && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Room"
            hint="Enter the first corner coordinates, or click on the canvas. Add corners then close to create walls and floor. Shift+click for instant rectangular room."
            mode="corner"
            onConfirm={(x, z) => {
              setCorners([[x, z]]);
              setShowPrompt(false);
            }}
            onDismiss={() => setShowPrompt(false)}
          />
        </Html>
      )}

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {corners.map((p, i) => (
        <mesh key={i} position={[p[0], 0.02, p[1]]}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshBasicMaterial color={i === 0 ? '#22c55e' : '#4f9eff'} depthTest={false} />
        </mesh>
      ))}

      {linePoints.length >= 2 && (
        <Line points={linePoints} color="#4f9eff" lineWidth={2} />
      )}

      {/* Close indicator */}
      {corners.length >= 3 && preview && (() => {
        const dx = preview[0] - corners[0][0];
        const dz = preview[1] - corners[0][1];
        return Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD ? (
          <mesh position={[corners[0][0], 0.02, corners[0][1]]}>
            <ringGeometry args={[0.12, 0.18, 16]} />
            <meshBasicMaterial color="#22c55e" depthTest={false} />
          </mesh>
        ) : null;
      })()}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {corners.length === 0
            ? 'Click corners to define room. Shift+click = instant rect room (Width×Depth).'
            : `${corners.length} corner(s). Close to first or Enter to create room.`}
        </div>
      </Html>
    </>
  );
}

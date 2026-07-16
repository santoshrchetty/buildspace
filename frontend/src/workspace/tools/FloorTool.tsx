'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import type { FloorObject } from '@/types';

export function FloorTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [points, setPoints] = useState<[number, number][]>([]);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [showPrompt, setShowPrompt] = useState(true);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  function getGroundPoint(nativeEvent: PointerEvent): [number, number] | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (raycaster.current.ray.intersectPlane(planeRef.current, hit)) {
      let x = hit.x;
      let z = hit.z;
      if (snapEnabled) {
        x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
        z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      }
      return [x, z];
    }
    return null;
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
    const point = getGroundPoint(e.nativeEvent);
    if (!point) return;

    // Close polygon if clicking near first point and have 3+ points
    if (points.length >= 3) {
      const dx = point[0] - points[0][0];
      const dz = point[1] - points[0][1];
      if (Math.sqrt(dx * dx + dz * dz) < 0.3) {
        createFloor();
        return;
      }
    }

    setPoints([...points, point]);
  }

  function handleDoubleClick(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    if (points.length >= 3) {
      createFloor();
    }
  }

  function createFloor() {
    const floor: FloorObject = {
      id: uuid(),
      type: 'floor',
      name: 'Floor',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points,
      visible: true,
      locked: false,
    };
    addObject(floor);
    setPoints([]);
    setPreview(null);
    setShowPrompt(true);
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const point = getGroundPoint(e.nativeEvent);
    if (point) setPreview(point);
  }

  // Build line points for preview
  const linePoints: [number, number, number][] = points.map((p) => [p[0], 0.02, p[1]]);
  if (preview && points.length > 0) {
    linePoints.push([preview[0], 0.02, preview[1]]);
  }

  return (
    <>
      {showPrompt && points.length === 0 && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Floor"
            hint="Enter the first corner coordinates, or click on the canvas. Add 3+ points then double-click or click near first point to close."
            mode="corner"
            onConfirm={(x, z) => {
              setPoints([[x, z]]);
              setShowPrompt(false);
            }}
            onDismiss={() => setShowPrompt(false)}
          />
        </Html>
      )}

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        onPointerDown={handlePointerDown}
        onDoubleClick={handleDoubleClick}
        onPointerMove={handlePointerMove}
        
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Point markers */}
      {points.map((p, i) => (
        <mesh key={i} position={[p[0], 0.05, p[1]]}>
          <sphereGeometry args={[0.08, 12, 12]} />
          <meshBasicMaterial color={i === 0 ? '#22c55e' : '#4f9eff'} />
        </mesh>
      ))}

      {/* Line preview */}
      {linePoints.length >= 2 && (
        <Line points={linePoints} color="#4f9eff" lineWidth={2} />
      )}
    </>
  );
}

'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { snapToEndpoint } from '@/engine/endpointSnap';
import { toolDefaults } from '@/components/ToolOptions';
import { drawState, notifyDrawState } from '@/components/ToolOptions';
import type { WallObject } from '@/types';

export function WallTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [startPoint, setStartPoint] = useState<[number, number] | null>(null);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [snapIndicator, setSnapIndicator] = useState<[number, number] | null>(null);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  // Check for overrides from panel
  useEffect(() => {
    const interval = setInterval(() => {
      if (!drawState.override || !startPoint) return;
      const ov = drawState.override;

      if (ov.type === 'length') {
        // Set endpoint at exact length from start in current direction
        if (preview) {
          const dx = preview[0] - startPoint[0];
          const dz = preview[1] - startPoint[1];
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > 0.01) {
            const newEnd: [number, number] = [
              startPoint[0] + (dx / dist) * ov.value,
              startPoint[1] + (dz / dist) * ov.value,
            ];
            createWall(startPoint, newEnd);
            setStartPoint(newEnd);
            setPreview(null);
          }
        }
        drawState.override = null;
      } else if (ov.type === 'confirm') {
        if (preview) {
          createWall(startPoint, preview);
          setStartPoint(preview);
          setPreview(null);
        }
        drawState.override = null;
      } else if (ov.type === 'start') {
        setStartPoint([ov.x, ov.z]);
        drawState.startX = ov.x;
        drawState.startZ = ov.z;
        drawState.hasStart = true;
        drawState.override = null;
        notifyDrawState();
      }
    }, 50);
    return () => clearInterval(interval);
  }, [startPoint, preview]);

  // Reset drawState on unmount
  useEffect(() => {
    return () => {
      drawState.hasStart = false;
      drawState.length = 0;
      notifyDrawState();
    };
  }, []);

  function getGroundPoint(nativeEvent: PointerEvent, constrain = false): [number, number] | null {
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
      if (constrain && startPoint) {
        const dx = Math.abs(x - startPoint[0]);
        const dz = Math.abs(z - startPoint[1]);
        if (dx >= dz) z = startPoint[1];
        else x = startPoint[0];
      }
      if (snapEnabled) {
        const ep = snapToEndpoint([x, z], objects);
        if (ep) { setSnapIndicator(ep); return ep; }
      }
      setSnapIndicator(null);
      return [x, z];
    }
    return null;
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const point = getGroundPoint(e.nativeEvent, !!startPoint);
    if (!point) return;

    if (!startPoint) {
      setStartPoint(point);
      drawState.startX = point[0];
      drawState.startZ = point[1];
      drawState.hasStart = true;
      drawState.length = 0;
      notifyDrawState();
    } else {
      createWall(startPoint, point);
      // Chain: next wall starts from this endpoint
      setStartPoint(point);
      setPreview(null);
      drawState.startX = point[0];
      drawState.startZ = point[1];
      drawState.length = 0;
      notifyDrawState();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (!startPoint) return;
    const point = getGroundPoint(e.nativeEvent, true);
    if (point) {
      setPreview(point);
      // Update drawState for panel
      const dx = point[0] - startPoint[0];
      const dz = point[1] - startPoint[1];
      drawState.endX = point[0];
      drawState.endZ = point[1];
      drawState.length = Math.sqrt(dx * dx + dz * dz);
      notifyDrawState();
    }
  }

  function createWall(start: [number, number], end: [number, number]) {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    if (Math.sqrt(dx * dx + dz * dz) < 0.05) return;

    const wall: WallObject = {
      id: uuid(),
      type: 'wall',
      name: 'Wall',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      start,
      end,
      height: toolDefaults.wall.height,
      thickness: toolDefaults.wall.thickness,
      visible: true,
      locked: false,
    };
    addObject(wall);
  }

  // Compute length for display
  let length = 0;
  if (startPoint && preview) {
    const dx = preview[0] - startPoint[0];
    const dz = preview[1] - startPoint[1];
    length = Math.sqrt(dx * dx + dz * dz);
  }

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Endpoint snap indicator */}
      {snapIndicator && (
        <mesh position={[snapIndicator[0], 0.04, snapIndicator[1]]}>
          <ringGeometry args={[0.1, 0.15, 16]} />
          <meshBasicMaterial color="#22c55e" depthTest={false} />
        </mesh>
      )}

      {/* Start point indicator */}
      {startPoint && (
        <mesh position={[startPoint[0], 0.05, startPoint[1]]}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshBasicMaterial color="#4f9eff" />
        </mesh>
      )}

      {/* Wall preview */}
      {startPoint && preview && (
        <>
          <WallPreview start={startPoint} end={preview} />
          {/* Length label */}
          <Html
            center
            position={[
              (startPoint[0] + preview[0]) / 2,
              toolDefaults.wall.height + 0.3,
              (startPoint[1] + preview[1]) / 2,
            ]}
          >
            <div className="bg-blue-500 text-white text-xs px-2 py-0.5 rounded whitespace-nowrap font-medium shadow">
              {length.toFixed(2)} m
            </div>
          </Html>
        </>
      )}
    </>
  );
}

function WallPreview({ start, end }: { start: [number, number]; end: [number, number] }) {
  const dx = end[0] - start[0];
  const dz = end[1] - start[1];
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 0.01) return null;

  const midX = (start[0] + end[0]) / 2;
  const midZ = (start[1] + end[1]) / 2;
  const angle = Math.atan2(dz, dx);

  return (
    <mesh
      position={[midX, toolDefaults.wall.height / 2, midZ]}
      rotation={[0, -angle, 0]}
    >
      <boxGeometry args={[length, toolDefaults.wall.height, toolDefaults.wall.thickness]} />
      <meshStandardMaterial color="#4f9eff" transparent opacity={0.4} />
    </mesh>
  );
}

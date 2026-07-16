'use client';

import { useRef, useState, useEffect } from 'react';
import { Html, Line } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { toolDefaults, drawState, notifyDrawState } from '@/components/ToolOptions';
import { computeInferenceLines } from '@/engine/inferenceLines';
import type { InferenceLine } from '@/engine/inferenceLines';
import { InferenceLines } from '@/workspace/InferenceLines';
import { usePlaneStore } from '@/store/planeStore';
import { useSnapPoint } from '@/hooks/useSnapPoint';
import { SnapMarker } from '@/workspace/SnapMarker';
import type { SnapPreview } from '@/engine/snapManager';
import type { WallObject } from '@/types';

import { FirstPointPrompt } from '@/components/FirstPointPrompt';

export function WallTool() {
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const [startPoint, setStartPoint] = useState<[number, number] | null>(null);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [snapResult, setSnapResult] = useState<SnapPreview | null>(null);
  const [inferLines, setInferLines] = useState<InferenceLine[]>([]);
  const { planeType, offset, threePlane } = usePlaneStore();
  const [showPrompt, setShowPrompt] = useState(true);
  const planeRef = useRef(threePlane);
  useEffect(() => { planeRef.current = threePlane; }, [threePlane]);
  const getSnap = useSnapPoint();

  // Plane mesh transform
  let planeRotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  let planePosition: [number, number, number] = [0, offset, 0];
  if (planeType === 'xz') { planeRotation = [0, 0, 0]; planePosition = [0, 0, offset]; }
  else if (planeType === 'yz') { planeRotation = [0, Math.PI / 2, 0]; planePosition = [offset, 0, 0]; }

  function to3D(u: number, v: number): [number, number, number] {
    if (planeType === 'xz') return [u, v, offset + 0.02];
    if (planeType === 'yz') return [offset + 0.02, v, u];
    return [u, offset + 0.02, v];
  }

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

  function constrainToAxis(uv: [number, number], from: [number, number]): [number, number] {
    const du = Math.abs(uv[0] - from[0]);
    const dv = Math.abs(uv[1] - from[1]);
    return du >= dv ? [uv[0], from[1]] : [from[0], uv[1]];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
    const snap = getSnap(e.nativeEvent);
    if (!snap) return;
    setSnapResult(snap);
    const point = startPoint ? constrainToAxis(snap.uv, startPoint) : snap.uv;

    if (!startPoint) {
      setStartPoint(point);
      drawState.startX = point[0]; drawState.startZ = point[1];
      drawState.hasStart = true; drawState.length = 0;
      notifyDrawState();
    } else {
      createWall(startPoint, point);
      setStartPoint(point);
      setPreview(null);
      drawState.startX = point[0]; drawState.startZ = point[1];
      drawState.length = 0;
      notifyDrawState();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const snap = getSnap(e.nativeEvent);
    if (!snap) return;
    setSnapResult(snap);
    if (!startPoint) return;

    const point = constrainToAxis(snap.uv, startPoint);
    setPreview(point);
    const dx = point[0] - startPoint[0], dz = point[1] - startPoint[1];
    setInferLines(
      snap.target.type === 'plane' || snap.target.type === 'grid'
        ? computeInferenceLines(point, objects, startPoint)
        : [],
    );
    drawState.endX = point[0]; drawState.endZ = point[1];
    drawState.length = Math.sqrt(dx * dx + dz * dz);
    notifyDrawState();
  }

  function createWall(start: [number, number], end: [number, number]) {
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    if (Math.sqrt(dx * dx + dz * dz) < 0.05) return;

    const { planeType, offset } = usePlaneStore.getState();
    let position: [number, number, number] = [0, 0, 0];
    if (planeType === 'xy') position = [0, offset, 0];
    else if (planeType === 'xz') position = [0, 0, offset];
    else position = [offset, 0, 0];

    const wall: WallObject = {
      id: uuid(),
      type: 'wall',
      name: 'Wall',
      position,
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
      {showPrompt && !startPoint && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Wall"
            hint="Enter the start point coordinates, or click on the canvas to place it."
            mode="point"
            onConfirm={(x, z) => {
              setStartPoint([x, z]);
              drawState.startX = x;
              drawState.startZ = z;
              drawState.hasStart = true;
              drawState.length = 0;
              notifyDrawState();
              setShowPrompt(false);
            }}
            onDismiss={() => setShowPrompt(false)}
          />
        </Html>
      )}

      <mesh
        rotation={planeRotation}
        position={planePosition}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Inference lines */}
      <InferenceLines lines={inferLines} />

      {snapResult && <SnapMarker snap={snapResult} />}

      {/* Start point indicator */}
      {startPoint && (
        <mesh position={to3D(startPoint[0], startPoint[1])}>
          <sphereGeometry args={[0.1, 16, 16]} />
          <meshBasicMaterial color="#4f9eff" />
        </mesh>
      )}

      {/* Wall preview */}
      {startPoint && preview && (
        <>
          <WallPreview start={startPoint} end={preview} planeType={planeType} offset={offset} />
          <Html
            center
            position={to3D(
              (startPoint[0] + preview[0]) / 2,
              (startPoint[1] + preview[1]) / 2,
            )}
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

function WallPreview({ start, end, planeType, offset }: {
  start: [number, number]; end: [number, number];
  planeType: string; offset: number;
}) {
  const dx = end[0] - start[0];
  const dz = end[1] - start[1];
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 0.01) return null;

  const midU = (start[0] + end[0]) / 2;
  const midV = (start[1] + end[1]) / 2;
  const angle = Math.atan2(dz, dx);
  const h = toolDefaults.wall.height;
  const t = toolDefaults.wall.thickness;

  let position: [number, number, number];
  let rotation: [number, number, number];

  if (planeType === 'xz') {
    position = [midU, midV, offset];
    rotation = [0, 0, -angle];
  } else if (planeType === 'yz') {
    position = [offset, midV, midU];
    rotation = [angle, 0, 0];
  } else {
    // xy ground plane — wall rises in Three.js Y (world Z)
    position = [midU, h / 2, midV];
    rotation = [0, -angle, 0];
  }

  return (
    <mesh position={position} rotation={rotation}>
      <boxGeometry args={[length, h, t]} />
      <meshStandardMaterial color="#4f9eff" transparent opacity={0.4} />
    </mesh>
  );
}

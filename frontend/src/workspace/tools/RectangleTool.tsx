'use client';

import { useRef, useState, useEffect } from 'react';
import { Line, Html } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { drawState, notifyDrawState } from '@/components/ToolOptions';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import { usePlaneStore } from '@/store/planeStore';
import { useSnapPoint } from '@/hooks/useSnapPoint';
import { SnapMarker } from '@/workspace/SnapMarker';
import type { SnapPreview } from '@/engine/snapManager';
import type { ProfileObject } from '@/types';
import { createRectProfile } from '@/engine/profile2d';
import { planeFromType, uvToWorld } from '@/engine/sketchPlane';
import { tryAutoFace } from '@/engine/faceFinder';

export function RectangleTool() {
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const { planeType, offset, threePlane } = usePlaneStore();
  const planeRef = useRef(threePlane);
  const getSnap = useSnapPoint();

  const [corner1, setCorner1] = useState<[number, number] | null>(null);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [snapResult, setSnapResult] = useState<SnapPreview | null>(null);
  const [showPrompt, setShowPrompt] = useState(true);

  useEffect(() => { planeRef.current = threePlane; }, [threePlane]);

  let planeRotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  let planePosition: [number, number, number] = [0, offset, 0];
  if (planeType === 'xz') { planeRotation = [0, 0, 0]; planePosition = [0, 0, offset]; }
  else if (planeType === 'yz') { planeRotation = [0, Math.PI / 2, 0]; planePosition = [offset, 0, 0]; }

  function to3D(u: number, v: number): [number, number, number] {
    if (planeType === 'xz') return [u, v, offset + 0.02];
    if (planeType === 'yz') return [offset + 0.02, v, u];
    return [u, offset + 0.02, v];
  }

  // Panel overrides
  useEffect(() => {
    const interval = setInterval(() => {
      if (drawState.override?.type === 'confirm' && corner1) {
        const w = drawState.width || 1;
        const d = drawState.depth || 1;
        createRectangle(corner1, [corner1[0] + w, corner1[1] + d]);
        setCorner1(null); setPreview(null);
        drawState.override = null; drawState.hasStart = false; notifyDrawState();
      } else if (drawState.override?.type === 'width' && corner1) {
        const w = drawState.override.value;
        drawState.width = w; drawState.override = null;
        setPreview([corner1[0] + w, corner1[1] + (drawState.depth || 1)]);
        notifyDrawState();
      } else if (drawState.override?.type === 'depth' && corner1) {
        const d = drawState.override.value;
        drawState.depth = d; drawState.override = null;
        setPreview([corner1[0] + (drawState.width || 1), corner1[1] + d]);
        notifyDrawState();
      } else if (drawState.override?.type === 'start') {
        const ov = drawState.override;
        setCorner1([ov.x, ov.z]);
        drawState.startX = ov.x; drawState.startZ = ov.z;
        drawState.hasStart = true; drawState.override = null; notifyDrawState();
      }
    }, 50);
    return () => clearInterval(interval);
  }, [corner1]);

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
    const snap = getSnap(e.nativeEvent);
    if (!snap) return;
    setSnapResult(snap);
    const pt = snap.uv;

    if (!corner1) {
      setCorner1(pt);
      drawState.startX = pt[0]; drawState.startZ = pt[1];
      drawState.hasStart = true; drawState.width = 0; drawState.depth = 0;
      notifyDrawState();
    } else {
      createRectangle(corner1, pt);
      setCorner1(null); setPreview(null);
      drawState.hasStart = false; notifyDrawState();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const snap = getSnap(e.nativeEvent);
    if (!snap) return;
    setSnapResult(snap);
    if (!corner1) return;
    const pt = snap.uv;
    setPreview(pt);
    drawState.width = Math.abs(pt[0] - corner1[0]);
    drawState.depth = Math.abs(pt[1] - corner1[1]);
    drawState.endX = pt[0]; drawState.endZ = pt[1];
    notifyDrawState();
  }

  function createRectangle(a: [number, number], b: [number, number]) {
    const w = Math.abs(b[0] - a[0]);
    const h = Math.abs(b[1] - a[1]);
    if (w < 0.05 || h < 0.05) return;

    const cx = (a[0] + b[0]) / 2;
    const cz = (a[1] + b[1]) / 2;
    const hw = w / 2, hh = h / 2;

    const profile2d = createRectProfile(a[0], a[1], b[0], b[1]);
    profile2d.id = uuid();

    const plane = planeFromType(planeType, offset);

    // World-space corner vertices
    const verticesWorld: [number, number, number][] = [
      uvToWorld(a[0], a[1], plane),
      uvToWorld(b[0], a[1], plane),
      uvToWorld(b[0], b[1], plane),
      uvToWorld(a[0], b[1], plane),
    ];

    const center3D = to3D(cx, cz);
    if (planeType === 'xz') center3D[2] -= 0.02;
    else if (planeType === 'yz') center3D[0] -= 0.02;
    else center3D[1] -= 0.02;

    let rotation: [number, number, number] = [0, 0, 0];
    if (planeType === 'xz') rotation = [Math.PI / 2, 0, 0];
    else if (planeType === 'yz') rotation = [Math.PI / 2, Math.PI / 2, 0];

    const obj: ProfileObject = {
      id: uuid(), type: 'profile', shape: 'rectangle', name: 'Rectangle',
      position: center3D, rotation, scale: [1, 1, 1],
      points: [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]],
      verticesWorld,
      plane,
      closed: true, extrudeHeight: 0, visible: true, locked: false, profile2d,
    };

    const autoFaces = tryAutoFace(objects, verticesWorld, true, plane);

    addObject(obj);
    for (const face of autoFaces) {
      const fcx = face.uv.reduce((s, p) => s + p[0], 0) / face.uv.length;
      const fcz = face.uv.reduce((s, p) => s + p[1], 0) / face.uv.length;
      const faceCenter3D = to3D(fcx, fcz);
      if (planeType === 'xz') faceCenter3D[2] -= 0.02;
      else if (planeType === 'yz') faceCenter3D[0] -= 0.02;
      else faceCenter3D[1] -= 0.02;

      addObject({
        id: uuid(), type: 'profile', shape: 'polygon', name: 'Face',
        position: faceCenter3D, rotation, scale: [1, 1, 1],
        points: face.uv.map(p => [p[0] - fcx, p[1] - fcz]),
        verticesWorld: face.world,
        plane,
        closed: true, extrudeHeight: 0, visible: true, locked: false,
      } as ProfileObject);
    }
  }

  const rectPoints: [number, number, number][] = [];
  if (corner1 && preview) {
    const [u1, v1] = corner1;
    const [u2, v2] = preview;
    rectPoints.push(to3D(u1, v1), to3D(u2, v1), to3D(u2, v2), to3D(u1, v2), to3D(u1, v1));
  }

  return (
    <>
      {showPrompt && !corner1 && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Rectangle"
            hint="Enter the first corner coordinates, or click anywhere on the canvas to place it."
            mode="corner"
            onConfirm={(x, z) => {
              setCorner1([x, z]);
              drawState.startX = x; drawState.startZ = z;
              drawState.hasStart = true; drawState.width = 0; drawState.depth = 0;
              notifyDrawState(); setShowPrompt(false);
            }}
            onDismiss={() => setShowPrompt(false)}
          />
        </Html>
      )}

      <mesh rotation={planeRotation} position={planePosition}
        onPointerDown={handlePointerDown} onPointerMove={handlePointerMove}>
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {snapResult && <SnapMarker snap={snapResult} />}

      {corner1 && (
        <mesh position={to3D(corner1[0], corner1[1])}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color="#a855f7" depthTest={false} />
        </mesh>
      )}

      {rectPoints.length > 1 && (
        <Line points={rectPoints} color="#a855f7" lineWidth={2} />
      )}
    </>
  );
}

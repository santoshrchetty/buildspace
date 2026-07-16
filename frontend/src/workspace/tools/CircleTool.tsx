'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { snapTo2D } from '@/engine/endpointSnap';
import { drawState, notifyDrawState } from '@/components/ToolOptions';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import { usePlaneStore } from '@/store/planeStore';
import type { ProfileObject } from '@/types';
import { createCircleProfile } from '@/engine/profile2d';
import { planeFromType, uvToWorld } from '@/engine/sketchPlane';

export function CircleTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const { planeType, offset, threePlane } = usePlaneStore();
  const planeRef = useRef(threePlane);
  const raycaster = useRef(new THREE.Raycaster());

  useEffect(() => { planeRef.current = threePlane; }, [threePlane]);

  let planeRotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  let planePosition: [number, number, number] = [0, offset, 0];

  if (planeType === 'xz') {
    planeRotation = [0, 0, 0];
    planePosition = [0, 0, offset];
  } else if (planeType === 'yz') {
    planeRotation = [0, Math.PI / 2, 0];
    planePosition = [offset, 0, 0];
  }

  function to3D(u: number, v: number): [number, number, number] {
    if (planeType === 'xz') return [u, v, offset + 0.02];
    if (planeType === 'yz') return [offset + 0.02, v, u];
    return [u, offset + 0.02, v];
  }
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [radius, setRadius] = useState(0);
  const [showPrompt, setShowPrompt] = useState(true);
  // Check for overrides from panel
  useEffect(() => {
    const interval = setInterval(() => {
      if (drawState.override?.type === 'confirm' && center && drawState.radius > 0.05) {
        createCircle(center, drawState.radius);
        setCenter(null);
        setRadius(0);
        drawState.override = null;
        drawState.hasStart = false;
        notifyDrawState();
      } else if (drawState.override?.type === 'radius' && center) {
        const r = drawState.override.value;
        drawState.radius = r;
        setRadius(r);
        drawState.override = null;
        notifyDrawState();
      } else if (drawState.override?.type === 'start') {
        const ov = drawState.override;
        setCenter([ov.x, ov.z]);
        drawState.startX = ov.x;
        drawState.startZ = ov.z;
        drawState.hasStart = true;
        drawState.override = null;
        notifyDrawState();
      }
    }, 50);
    return () => clearInterval(interval);
  }, [center]);

  function getGroundPoint(e: PointerEvent): [number, number] | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, hit)) return null;

    let x = hit.x, y = hit.y, z = hit.z;
    if (snapEnabled) {
      x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      y = Math.round(y / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
    }

    let u = x;
    let v = z;
    if (planeType === 'xz') {
      u = x;
      v = y;
    } else if (planeType === 'yz') {
      u = z;
      v = y;
    }

    if (snapEnabled) {
      const snap = snapTo2D([u, v], objects);
      if (snap) return snap.point;
    }
    return [u, v];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    if (!center) {
      setCenter(pt);
      drawState.startX = pt[0];
      drawState.startZ = pt[1];
      drawState.hasStart = true;
      drawState.radius = 0;
      notifyDrawState();
    } else {
      const r = Math.sqrt((pt[0] - center[0]) ** 2 + (pt[1] - center[1]) ** 2);
      if (r > 0.05) createCircle(center, r);
      setCenter(null);
      setRadius(0);
      drawState.hasStart = false;
      notifyDrawState();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (!center) return;
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;
    const r = Math.sqrt((pt[0] - center[0]) ** 2 + (pt[1] - center[1]) ** 2);
    setRadius(r);
    drawState.radius = r;
    notifyDrawState();
  }

  function createCircle(c: [number, number], r: number) {
    const profile2d = createCircleProfile(0, 0, r);
    profile2d.id = uuid();

    const plane = planeFromType(planeType, offset);
    const centerWorld = uvToWorld(c[0], c[1], plane);

    const center3D = to3D(c[0], c[1]);
    if (planeType === 'xz') center3D[2] -= 0.02;
    else if (planeType === 'yz') center3D[0] -= 0.02;
    else center3D[1] -= 0.02;

    let rotation: [number, number, number] = [0, 0, 0];
    if (planeType === 'xz') rotation = [Math.PI / 2, 0, 0];
    else if (planeType === 'yz') rotation = [Math.PI / 2, Math.PI / 2, 0];

    // Generate world-space boundary vertices for the circle
    const segs = 32;
    const verticesWorld: [number, number, number][] = [];
    for (let i = 0; i < segs; i++) {
      const angle = (i / segs) * Math.PI * 2;
      verticesWorld.push(uvToWorld(c[0] + Math.cos(angle) * r, c[1] + Math.sin(angle) * r, plane));
    }

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'circle',
      name: 'Circle',
      position: center3D,
      rotation,
      scale: [1, 1, 1],
      radius: r,
      segments: segs,
      verticesWorld,
      plane,
      extrudeHeight: 0,
      visible: true,
      locked: false,
      profile2d,
    };
    addObject(obj);
  }

  // Preview
  const previewPoints: [number, number, number][] = [];
  if (center && radius > 0.05) {
    const segs = 32;
    for (let i = 0; i <= segs; i++) {
      const angle = (i / segs) * Math.PI * 2;
      const u = center[0] + Math.cos(angle) * radius;
      const v = center[1] + Math.sin(angle) * radius;
      previewPoints.push(to3D(u, v));
    }
  }

  return (
    <>
      {showPrompt && !center && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Circle"
            hint="Enter the center point coordinates, or click on the canvas to place the center."
            mode="center"
            onConfirm={(x, z) => {
              setCenter([x, z]);
              drawState.startX = x;
              drawState.startZ = z;
              drawState.hasStart = true;
              drawState.radius = 0;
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

      {center && (
        <mesh position={to3D(center[0], center[1])}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color="#f59e0b" depthTest={false} />
        </mesh>
      )}

      {previewPoints.length > 1 && (
        <Line points={previewPoints} color="#f59e0b" lineWidth={2} />
      )}
    </>
  );
}

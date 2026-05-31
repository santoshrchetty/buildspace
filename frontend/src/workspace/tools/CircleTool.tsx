'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { snapToEndpoint } from '@/engine/endpointSnap';
import { drawState, notifyDrawState } from '@/components/ToolOptions';
import type { ProfileObject } from '@/types';
import { createCircleProfile } from '@/engine/profile2d';

export function CircleTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [radius, setRadius] = useState(0);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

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
    let x = hit.x, z = hit.z;
    if (snapEnabled) {
      x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      const ep = snapToEndpoint([x, z], objects);
      if (ep) return ep;
    }
    return [x, z];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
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

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'circle',
      name: 'Circle',
      position: [c[0], 0, c[1]],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      radius: r,
      segments: 32,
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
      previewPoints.push([
        center[0] + Math.cos(angle) * radius,
        0.02,
        center[1] + Math.sin(angle) * radius,
      ]);
    }
  }

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {center && (
        <mesh position={[center[0], 0.02, center[1]]}>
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

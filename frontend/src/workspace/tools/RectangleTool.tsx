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
import { createRectProfile } from '@/engine/profile2d';

export function RectangleTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [corner1, setCorner1] = useState<[number, number] | null>(null);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  // Check for confirm override from panel
  useEffect(() => {
    const interval = setInterval(() => {
      if (drawState.override?.type === 'confirm' && corner1) {
        const w = drawState.width || 1;
        const d = drawState.depth || 1;
        createRectangle(corner1, [corner1[0] + w, corner1[1] + d]);
        setCorner1(null);
        setPreview(null);
        drawState.override = null;
        drawState.hasStart = false;
        notifyDrawState();
      } else if (drawState.override?.type === 'width' && corner1) {
        const w = drawState.override.value;
        drawState.width = w;
        drawState.override = null;
        setPreview([corner1[0] + w, corner1[1] + (drawState.depth || 1)]);
        notifyDrawState();
      } else if (drawState.override?.type === 'depth' && corner1) {
        const d = drawState.override.value;
        drawState.depth = d;
        drawState.override = null;
        setPreview([corner1[0] + (drawState.width || 1), corner1[1] + d]);
        notifyDrawState();
      } else if (drawState.override?.type === 'start') {
        const ov = drawState.override;
        setCorner1([ov.x, ov.z]);
        drawState.startX = ov.x;
        drawState.startZ = ov.z;
        drawState.hasStart = true;
        drawState.override = null;
        notifyDrawState();
      }
    }, 50);
    return () => clearInterval(interval);
  }, [corner1]);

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

    if (!corner1) {
      setCorner1(pt);
      drawState.startX = pt[0];
      drawState.startZ = pt[1];
      drawState.hasStart = true;
      drawState.width = 0;
      drawState.depth = 0;
      notifyDrawState();
    } else {
      createRectangle(corner1, pt);
      setCorner1(null);
      setPreview(null);
      drawState.hasStart = false;
      notifyDrawState();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (!corner1) return;
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;
    setPreview(pt);

    drawState.width = Math.abs(pt[0] - corner1[0]);
    drawState.depth = Math.abs(pt[1] - corner1[1]);
    drawState.endX = pt[0];
    drawState.endZ = pt[1];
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

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'rectangle',
      name: 'Rectangle',
      position: [cx, 0, cz],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points: [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]],
      closed: true,
      extrudeHeight: 0,
      visible: true,
      locked: false,
      profile2d,
    };
    addObject(obj);
  }

  const rectPoints: [number, number, number][] = [];
  if (corner1 && preview) {
    const [x1, z1] = corner1;
    const [x2, z2] = preview;
    rectPoints.push([x1, 0.02, z1], [x2, 0.02, z1], [x2, 0.02, z2], [x1, 0.02, z2], [x1, 0.02, z1]);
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

      {corner1 && (
        <mesh position={[corner1[0], 0.02, corner1[1]]}>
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

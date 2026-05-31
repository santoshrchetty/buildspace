'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import type { ProfileObject } from '@/types';
import type { ArcEdge, Profile2D } from '@/engine/profile2d';

type Phase = 'center' | 'radius' | 'sweep';

export function ArcTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [phase, setPhase] = useState<Phase>('center');
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [radius, setRadius] = useState(0);
  const [startAngle, setStartAngle] = useState(0);
  const [sweepAngle, setSweepAngle] = useState(0);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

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
    }
    return [x, z];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    if (phase === 'center') {
      setCenter(pt);
      setPhase('radius');
    } else if (phase === 'radius' && center) {
      const r = Math.sqrt((pt[0] - center[0]) ** 2 + (pt[1] - center[1]) ** 2);
      if (r < 0.05) return;
      setRadius(r);
      setStartAngle(Math.atan2(pt[1] - center[1], pt[0] - center[0]));
      setPhase('sweep');
    } else if (phase === 'sweep' && center) {
      const endAngle = Math.atan2(pt[1] - center[1], pt[0] - center[0]);
      let sweep = endAngle - startAngle;
      if (sweep <= 0) sweep += Math.PI * 2;
      createArc(center, radius, startAngle, sweep);
      reset();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt || !center) return;

    if (phase === 'radius') {
      setRadius(Math.sqrt((pt[0] - center[0]) ** 2 + (pt[1] - center[1]) ** 2));
    } else if (phase === 'sweep') {
      const angle = Math.atan2(pt[1] - center[1], pt[0] - center[0]);
      let sweep = angle - startAngle;
      if (sweep <= 0) sweep += Math.PI * 2;
      setSweepAngle(sweep);
    }
  }

  function reset() {
    setPhase('center');
    setCenter(null);
    setRadius(0);
    setStartAngle(0);
    setSweepAngle(0);
  }

  function createArc(c: [number, number], r: number, start: number, sweep: number) {
    const startPt: [number, number] = [Math.cos(start) * r, Math.sin(start) * r];
    const endPt: [number, number] = [Math.cos(start + sweep) * r, Math.sin(start + sweep) * r];

    const arcEdge: ArcEdge = {
      type: 'arc',
      start: startPt,
      end: endPt,
      center: [0, 0],
      radius: r,
      clockwise: false,
    };

    const profile2d: Profile2D = {
      id: uuid(),
      edges: [arcEdge],
      closed: false,
      position: [c[0], c[1]],
    };

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'arc',
      name: 'Arc',
      position: [c[0], 0, c[1]],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      radius: r,
      arcAngle: sweep,
      segments: 32,
      extrudeHeight: 0,
      closed: false,
      visible: true,
      locked: false,
      profile2d,
    };
    (obj as any).startAngle = start;
    addObject(obj);
  }

  // Preview arc
  const previewPoints: [number, number, number][] = [];
  if (center && radius > 0.05 && phase === 'sweep') {
    const segs = 32;
    const sweep = sweepAngle || 0.01;
    for (let i = 0; i <= segs; i++) {
      const angle = startAngle + (i / segs) * sweep;
      previewPoints.push([
        center[0] + Math.cos(angle) * radius,
        0.02,
        center[1] + Math.sin(angle) * radius,
      ]);
    }
  }

  const instructions: Record<Phase, string> = {
    center: 'Click to set arc center',
    radius: 'Click to set radius and start angle',
    sweep: 'Click to set end angle',
  };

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

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {instructions[phase]}
        </div>
      </Html>
    </>
  );
}

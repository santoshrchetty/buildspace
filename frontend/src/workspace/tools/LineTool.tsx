'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { snapToEndpoint } from '@/engine/endpointSnap';
import type { ProfileObject } from '@/types';

const CLOSE_THRESHOLD = 0.3;

export function LineTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [points, setPoints] = useState<[number, number][]>([]);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [constrain, setConstrain] = useState(false);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  // Shift for perpendicular constraint, Enter to finish open line
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Shift') setConstrain(true);
      if (e.key === 'Enter' && points.length >= 2) finishProfile(points, false);
      if (e.key === 'Escape') { setPoints([]); setPreview(null); }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === 'Shift') setConstrain(false);
    }
    function onTouchAction(e: Event) {
      const action = (e as CustomEvent).detail;
      if (action === 'finish' && points.length >= 2) finishProfile(points, false);
      if (action === 'cancel') { setPoints([]); setPreview(null); }
      if (action === 'toggle-perpendicular') setConstrain((c) => !c);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('touch-action', onTouchAction);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('touch-action', onTouchAction);
    };
  }, [points]);

  // Double-click to finish
  const lastClickTime = useRef(0);
  const lastClickPt = useRef<[number, number] | null>(null);

  const objects = useEditorStore((s) => s.scene.objects);
  const [snapIndicator, setSnapIndicator] = useState<[number, number] | null>(null);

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
    // Perpendicular constraint relative to last point
    if (constrain && points.length > 0) {
      const last = points[points.length - 1];
      const dx = Math.abs(x - last[0]);
      const dz = Math.abs(z - last[1]);
      if (dx >= dz) z = last[1]; else x = last[0];
    }
    // Endpoint snap
    if (snapEnabled) {
      const ep = snapToEndpoint([x, z], objects);
      if (ep) { setSnapIndicator(ep); return ep; }
    }
    setSnapIndicator(null);
    return [x, z];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    const now = Date.now();
    // Double-click finishes the line (if 2+ points already placed)
    if (lastClickPt.current && points.length >= 2 && now - lastClickTime.current < 400) {
      const dx = pt[0] - lastClickPt.current[0];
      const dz = pt[1] - lastClickPt.current[1];
      if (Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD) {
        finishProfile(points, false);
        lastClickTime.current = 0;
        return;
      }
    }
    lastClickTime.current = now;
    lastClickPt.current = pt;

    // Close polygon if clicking near first point
    if (points.length >= 3) {
      const dx = pt[0] - points[0][0];
      const dz = pt[1] - points[0][1];
      if (Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD) {
        finishProfile(points, true);
        return;
      }
    }

    setPoints([...points, pt]);
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const pt = getGroundPoint(e.nativeEvent);
    if (pt) setPreview(pt);
  }

  function finishProfile(pts: [number, number][], closed: boolean) {
    if (pts.length < 2) return;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const relPoints: [number, number][] = pts.map((p) => [p[0] - cx, p[1] - cz]);

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'polygon',
      name: closed ? 'Polygon' : 'Polyline',
      position: [cx, 0, cz],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points: relPoints,
      closed,
      extrudeHeight: 0,
      visible: true,
      locked: false,
    };
    addObject(obj);
    setPoints([]);
    setPreview(null);
  }

  const linePoints: [number, number, number][] = points.map((p) => [p[0], 0.02, p[1]]);
  if (preview && points.length > 0) linePoints.push([preview[0], 0.02, preview[1]]);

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

      {/* Endpoint snap indicator */}
      {snapIndicator && (
        <mesh position={[snapIndicator[0], 0.04, snapIndicator[1]]}>
          <ringGeometry args={[0.1, 0.15, 16]} />
          <meshBasicMaterial color="#22c55e" depthTest={false} />
        </mesh>
      )}

      {points.map((p, i) => (
        <mesh key={i} position={[p[0], 0.02, p[1]]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color={i === 0 ? '#22c55e' : '#4f9eff'} depthTest={false} />
        </mesh>
      ))}

      {linePoints.length >= 2 && (
        <Line points={linePoints} color="#4f9eff" lineWidth={2} />
      )}

      {/* Close indicator */}
      {points.length >= 3 && preview && (() => {
        const dx = preview[0] - points[0][0];
        const dz = preview[1] - points[0][1];
        return Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD ? (
          <mesh position={[points[0][0], 0.02, points[0][1]]}>
            <ringGeometry args={[0.12, 0.18, 16]} />
            <meshBasicMaterial color="#22c55e" depthTest={false} />
          </mesh>
        ) : null;
      })()}

      {points.length > 0 && (
        <Html center position={[0, 4, 0]}>
          <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
            Click to add points. Double-click or Enter to finish. Close to first = polygon. Shift = perpendicular. Esc = cancel.
          </div>
        </Html>
      )}
    </>
  );
}

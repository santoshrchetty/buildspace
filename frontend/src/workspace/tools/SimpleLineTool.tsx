'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { snapToEndpoint } from '@/engine/endpointSnap';
import { drawState, notifyDrawState } from '@/components/ToolOptions';
import type { ProfileObject } from '@/types';

export function SimpleLineTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [start, setStart] = useState<[number, number] | null>(null);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const [snapIndicator, setSnapIndicator] = useState<[number, number] | null>(null);
  const [chaining, setChaining] = useState(false);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  // Escape breaks the chain + touch action events
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') reset();
    }
    function onTouchAction(e: Event) {
      const action = (e as CustomEvent).detail;
      if (action === 'cancel') reset();
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('touch-action', onTouchAction);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touch-action', onTouchAction);
    };
  }, []);

  function reset() {
    setStart(null);
    setPreview(null);
    setChaining(false);
    setSnapIndicator(null);
    drawState.hasStart = false;
    drawState.length = 0;
    notifyDrawState();
  }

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

  function constrainPerpendicular(pt: [number, number], from: [number, number]): [number, number] {
    const dx = Math.abs(pt[0] - from[0]);
    const dz = Math.abs(pt[1] - from[1]);
    if (dx >= dz) return [pt[0], from[1]]; // lock to X
    return [from[0], pt[1]]; // lock to Z
  }

  function applySnaps(pt: [number, number]): [number, number] {
    if (!snapEnabled) return pt;
    const snapped = snapToEndpoint(pt, objects);
    if (snapped) {
      setSnapIndicator(snapped);
      return snapped;
    }
    setSnapIndicator(null);
    return pt;
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();

    let pt: [number, number] | null = null;

    // Check for override from the panel
    if (drawState.override) {
      const ov = drawState.override;
      if (ov.type === 'start' && !start) {
        pt = [ov.x, ov.z];
      } else if (ov.type === 'end' && start) {
        pt = [ov.x, ov.z];
      } else if (ov.type === 'length' && start) {
        const raw = getGroundPoint(e.nativeEvent);
        if (raw) {
          const constrained = constrainPerpendicular(raw, start);
          const dx = constrained[0] - start[0];
          const dz = constrained[1] - start[1];
          const dist = Math.sqrt(dx * dx + dz * dz);
          if (dist > 0.01) {
            pt = [start[0] + (dx / dist) * ov.value, start[1] + (dz / dist) * ov.value];
          }
        }
      }
      drawState.override = null;
    }

    if (!pt) {
      const raw = getGroundPoint(e.nativeEvent);
      if (!raw) return;
      if (!start) {
        pt = applySnaps(raw);
      } else {
        pt = constrainPerpendicular(raw, start);
        pt = applySnaps(pt);
      }
    }

    if (!pt) return;

    if (!start) {
      setStart(pt);
      setChaining(false);
      drawState.startX = pt[0];
      drawState.startZ = pt[1];
      drawState.hasStart = true;
      notifyDrawState();
    } else {
      const dx = pt[0] - start[0];
      const dz = pt[1] - start[1];
      if (Math.sqrt(dx * dx + dz * dz) < 0.05) return;

      createLine(start, pt);
      setStart(pt);
      setChaining(true);
      setPreview(null);
      drawState.startX = pt[0];
      drawState.startZ = pt[1];
      drawState.hasStart = true;
      notifyDrawState();
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const raw = getGroundPoint(e.nativeEvent);
    if (!raw || !start) { setPreview(null); return; }
    let pt = constrainPerpendicular(raw, start);
    pt = applySnaps(pt);
    setPreview(pt);

    // Update live draw state for the panel
    drawState.endX = pt[0];
    drawState.endZ = pt[1];
    const dx = pt[0] - start[0];
    const dz = pt[1] - start[1];
    drawState.length = Math.sqrt(dx * dx + dz * dz);
    notifyDrawState();
  }

  function createLine(a: [number, number], b: [number, number]) {
    const cx = (a[0] + b[0]) / 2;
    const cz = (a[1] + b[1]) / 2;

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'polygon',
      name: 'Line',
      position: [cx, 0, cz],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points: [[a[0] - cx, a[1] - cz], [b[0] - cx, b[1] - cz]],
      closed: false,
      extrudeHeight: 0,
      visible: true,
      locked: false,
    };
    addObject(obj);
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
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Snap indicator */}
      {snapIndicator && (
        <mesh position={[snapIndicator[0], 0.04, snapIndicator[1]]}>
          <ringGeometry args={[0.1, 0.15, 16]} />
          <meshBasicMaterial color="#22c55e" depthTest={false} />
        </mesh>
      )}

      {/* Start point */}
      {start && (
        <mesh position={[start[0], 0.02, start[1]]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color={chaining ? '#22c55e' : '#4f9eff'} depthTest={false} />
        </mesh>
      )}

      {/* Preview line */}
      {start && preview && (
        <Line
          points={[[start[0], 0.02, start[1]], [preview[0], 0.02, preview[1]]]}
          color="#4f9eff"
          lineWidth={2}
        />
      )}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {!start
            ? 'Click to start line (snaps to endpoints)'
            : chaining
              ? 'Chaining — click next point (perpendicular). Esc to stop.'
              : 'Click endpoint (perpendicular). Lines will chain automatically.'}
        </div>
      </Html>
    </>
  );
}

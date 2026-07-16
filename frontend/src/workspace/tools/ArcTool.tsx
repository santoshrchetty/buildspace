'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import { usePlaneStore } from '@/store/planeStore';
import type { ProfileObject } from '@/types';
import type { ArcEdge, Profile2D, Vertex2D } from '@/engine/profile2d';
import { planeFromType, uvToWorld } from '@/engine/sketchPlane';

type Phase = 'center' | 'radius' | 'sweep';

export function ArcTool() {
  const { camera, gl } = useThree();
  const addObject = useEditorStore((s) => s.addObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const { planeType, offset, threePlane } = usePlaneStore();
  const planeRef = useRef(threePlane);
  const raycaster = useRef(new THREE.Raycaster());

  const [phase, setPhase] = useState<Phase>('center');
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [radius, setRadius] = useState(0);
  const [startAngle, setStartAngle] = useState(0);
  const [sweepAngle, setSweepAngle] = useState(0);
  const [showPrompt, setShowPrompt] = useState(true);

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
    if (planeType === 'xz') {
      return [u, v, offset + 0.02];
    }
    if (planeType === 'yz') {
      return [offset + 0.02, v, u];
    }
    return [u, offset + 0.02, v];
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
    return [u, v];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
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
    setShowPrompt(true);
  }

  function createArc(c: [number, number], r: number, start: number, sweep: number) {
    const startPt: [number, number] = [Math.cos(start) * r, Math.sin(start) * r];
    const endPt: [number, number] = [Math.cos(start + sweep) * r, Math.sin(start + sweep) * r];

    const vStart: Vertex2D = { id: uuid(), position: startPt };
    const vEnd: Vertex2D = { id: uuid(), position: endPt };

    const arcEdge: ArcEdge = {
      id: uuid(),
      type: 'arc',
      startVertexId: vStart.id,
      endVertexId: vEnd.id,
      center: [0, 0],
      clockwise: false,
    };

    const profile2d: Profile2D = {
      id: uuid(),
      vertices: { [vStart.id]: vStart, [vEnd.id]: vEnd },
      edges: [arcEdge],
      closed: false,
      position: [c[0], c[1]],
    };

    const plane = planeFromType(planeType, offset);

    const center3D = to3D(c[0], c[1]);
    if (planeType === 'xz') center3D[2] -= 0.02;
    else if (planeType === 'yz') center3D[0] -= 0.02;
    else center3D[1] -= 0.02;

    let rotation: [number, number, number] = [0, 0, 0];
    if (planeType === 'xz') {
      rotation = [Math.PI / 2, 0, 0];
    } else if (planeType === 'yz') {
      rotation = [Math.PI / 2, Math.PI / 2, 0];
    }

    // Generate world-space arc boundary vertices
    const segs = 32;
    const verticesWorld: [number, number, number][] = [];
    verticesWorld.push(uvToWorld(c[0], c[1], plane)); // center
    for (let i = 0; i <= segs; i++) {
      const angle = start + (i / segs) * sweep;
      verticesWorld.push(uvToWorld(c[0] + Math.cos(angle) * r, c[1] + Math.sin(angle) * r, plane));
    }

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'arc',
      name: 'Arc',
      position: center3D,
      rotation,
      scale: [1, 1, 1],
      radius: r,
      arcAngle: sweep,
      segments: 32,
      verticesWorld,
      plane,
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
      const u = center[0] + Math.cos(angle) * radius;
      const v = center[1] + Math.sin(angle) * radius;
      previewPoints.push(to3D(u, v));
    }
  }

  const instructions: Record<Phase, string> = {
    center: 'Click to set arc center',
    radius: 'Click to set radius and start angle',
    sweep: 'Click to set end angle',
  };

  return (
    <>
      {showPrompt && phase === 'center' && !center && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Arc"
            hint="Enter the arc center coordinates, or click on the canvas to place it. Then set radius and sweep angle."
            mode="center-arc"
            onConfirm={(x, z) => {
              setCenter([x, z]);
              setPhase('radius');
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

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {instructions[phase]}
        </div>
      </Html>
    </>
  );
}

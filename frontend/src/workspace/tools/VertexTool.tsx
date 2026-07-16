'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { usePlaneStore } from '@/store/planeStore';
import type { PlaneType } from '@/store/planeStore';
import type { WallObject, ProfileObject } from '@/types';

type Pt2 = [number, number];

interface VertexHandle {
  objId: string;
  vertexIndex: number; // index in points array, or -1=start / -2=end for walls
  world: Pt2;          // current world 2D position
}

const HOVER_RADIUS = 0.35;

export function VertexTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const { planeType, offset } = usePlaneStore();

  const raycaster = useRef(new THREE.Raycaster());

  const [hovered, setHovered] = useState<VertexHandle | null>(null);
  const [dragging, setDragging] = useState<VertexHandle | null>(null);

  let planeRotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  let planePosition: [number, number, number] = [0, offset, 0];
  if (planeType === 'xz') { planeRotation = [0, 0, 0]; planePosition = [0, 0, offset]; }
  else if (planeType === 'yz') { planeRotation = [0, Math.PI / 2, 0]; planePosition = [offset, 0, 0]; }

  function to3D(u: number, v: number): [number, number, number] {
    if (planeType === 'xz') return [u, v, offset + 0.02];
    if (planeType === 'yz') return [offset + 0.02, v, u];
    return [u, offset + 0.02, v];
  }

  function getPlanePoint(e: PointerEvent): Pt2 | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    const plane = new THREE.Plane();
    if (planeType === 'xy') plane.set(new THREE.Vector3(0, 1, 0), -offset);
    else if (planeType === 'xz') plane.set(new THREE.Vector3(0, 0, 1), -offset);
    else plane.set(new THREE.Vector3(1, 0, 0), -offset);

    if (!raycaster.current.ray.intersectPlane(plane, hit)) return null;
    let u = hit.x, v = hit.z;
    if (planeType === 'xz') { u = hit.x; v = hit.y; }
    else if (planeType === 'yz') { u = hit.z; v = hit.y; }

    if (snapEnabled) {
      u = Math.round(u / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      v = Math.round(v / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
    }
    return [u, v];
  }

  /** Collect all vertex handles from scene objects */
  function collectHandles(): VertexHandle[] {
    const handles: VertexHandle[] = [];
    for (const obj of objects) {
      if (!obj.visible || obj.locked) continue;
      if (obj.type === 'wall') {
        const w = obj as WallObject;
        handles.push({ objId: w.id, vertexIndex: -1, world: [...w.start] });
        handles.push({ objId: w.id, vertexIndex: -2, world: [...w.end] });
      } else if (obj.type === 'profile') {
        const p = obj as ProfileObject;
        if (!p.points) continue;
        // Only handle flat open/closed polygons (not extruded)
        if (p.extrudeHeight > 0) continue;
        const isOpen = !p.closed && p.shape === 'polygon';
        if (!isOpen && !p.closed) continue;
        p.points.forEach((pt, i) => {
          handles.push({
            objId: p.id,
            vertexIndex: i,
            world: profilePtToWorld(pt, p.position, planeType),
          });
        });
      }
    }
    return handles;
  }

  function findNearest(pt: Pt2, handles: VertexHandle[]): VertexHandle | null {
    let best: VertexHandle | null = null;
    let bestDist = HOVER_RADIUS;
    for (const h of handles) {
      const d = Math.sqrt((pt[0] - h.world[0]) ** 2 + (pt[1] - h.world[1]) ** 2);
      if (d < bestDist) { bestDist = d; best = h; }
    }
    return best;
  }

  function applyDrag(handle: VertexHandle, newWorld: Pt2) {
    const obj = objects.find((o) => o.id === handle.objId);
    if (!obj) return;

    if (obj.type === 'wall') {
      const w = obj as WallObject;
      if (handle.vertexIndex === -1) updateObject(w.id, { start: newWorld });
      else updateObject(w.id, { end: newWorld });
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      if (!p.points) return;
      const newLocal = worldPtToProfile(newWorld, p.position, planeType);
      const newPoints = p.points.map((pt, i) =>
        i === handle.vertexIndex ? newLocal : pt
      ) as [number, number][];
      updateObject(p.id, { points: newPoints });
    }
  }

  const handles = collectHandles();

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const pt = getPlanePoint(e.nativeEvent);
    if (!pt) return;

    if (dragging) {
      applyDrag(dragging, pt);
      // Update dragging world pos for visual
      setDragging({ ...dragging, world: pt });
      return;
    }

    setHovered(findNearest(pt, handles));
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const pt = getPlanePoint(e.nativeEvent);
    if (!pt) return;
    const nearest = findNearest(pt, handles);
    if (nearest) setDragging(nearest);
  }

  function handlePointerUp() {
    if (dragging) setDragging(null);
  }

  return (
    <>
      <mesh
        rotation={planeRotation}
        position={planePosition}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <planeGeometry args={[200, 200]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Vertex handles */}
      {handles.map((h, i) => {
        const isHovered = hovered?.objId === h.objId && hovered.vertexIndex === h.vertexIndex;
        const isDragging = dragging?.objId === h.objId && dragging.vertexIndex === h.vertexIndex;
        const pos = to3D(h.world[0], h.world[1]);
        return (
          <mesh key={i} position={pos}>
            <sphereGeometry args={[isDragging ? 0.12 : isHovered ? 0.11 : 0.07, 8, 8]} />
            <meshBasicMaterial
              color={isDragging ? '#f59e0b' : isHovered ? '#3b82f6' : '#94a3b8'}
              depthTest={false}
            />
          </mesh>
        );
      })}

      <Html center position={[0, 0, 0]} style={{ width: '100vw', pointerEvents: 'none', position: 'absolute', bottom: 40, left: 0 }}>
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 bg-white/90 border border-[#d0d0d0] text-[#333] text-[11px] px-3 py-1 rounded shadow-sm whitespace-nowrap">
          {dragging ? 'Drag to reposition vertex' : hovered ? 'Click and drag vertex' : 'Hover over a vertex to select'}
        </div>
      </Html>
    </>
  );
}

// ─── Profile UV helpers ───────────────────────────────────────────────────────

/** Convert a profile local point + object position → world UV on the active plane. */
function profilePtToWorld(pt: Pt2, pos: [number, number, number], planeType: PlaneType): Pt2 {
  if (planeType === 'xz') return [pt[0] + pos[0], pt[1] + pos[1]]; // front: u=X, v=Z(up=threeY)
  if (planeType === 'yz') return [pt[0] + pos[2], pt[1] + pos[1]]; // side: u=Y(depth=threeZ), v=Z(up=threeY)
  return [pt[0] + pos[0], pt[1] + pos[2]]; // xy ground: u=X, v=Y(depth=threeZ)
}

function worldPtToProfile(world: Pt2, pos: [number, number, number], planeType: PlaneType): Pt2 {
  if (planeType === 'xz') return [world[0] - pos[0], world[1] - pos[1]];
  if (planeType === 'yz') return [world[0] - pos[2], world[1] - pos[1]];
  return [world[0] - pos[0], world[1] - pos[2]]; // xy ground
}

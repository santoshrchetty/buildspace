'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { pasteState } from '@/hooks/useKeyboardShortcuts';
import type { ObjectType, WallObject, ProfileObject } from '@/types';

export function SelectTool() {
  const { camera, gl } = useThree();
  const select = useEditorStore((s) => s.select);
  const selectMultiple = useEditorStore((s) => s.selectMultiple);
  const objects = useEditorStore((s) => s.scene.objects);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  const [dragStart, setDragStart] = useState<[number, number] | null>(null);
  const [dragEnd, setDragEnd] = useState<[number, number] | null>(null);
  const [dragging, setDragging] = useState(false);

  function getGroundPoint(e: PointerEvent): [number, number] | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, hit)) return null;
    return [hit.x, hit.z];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;
    setDragStart(pt);
    setDragEnd(pt);
    setDragging(true);
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (!dragging) return;
    const pt = getGroundPoint(e.nativeEvent);
    if (pt) setDragEnd(pt);
  }

  function handlePointerUp(e: { nativeEvent: PointerEvent }) {
    if (!dragging || !dragStart || !dragEnd) {
      setDragging(false);
      return;
    }

    const dx = Math.abs(dragEnd[0] - dragStart[0]);
    const dz = Math.abs(dragEnd[1] - dragStart[1]);

    // Check paste mode first
    if (pasteState.active && dx < 0.1 && dz < 0.1) {
      const clickPt = dragEnd;
      placePastedObjects(clickPt);
      setDragging(false);
      setDragStart(null);
      setDragEnd(null);
      return;
    }

    if (dx < 0.1 && dz < 0.1) {
      select(null);
    } else {
      const minX = Math.min(dragStart[0], dragEnd[0]);
      const maxX = Math.max(dragStart[0], dragEnd[0]);
      const minZ = Math.min(dragStart[1], dragEnd[1]);
      const maxZ = Math.max(dragStart[1], dragEnd[1]);

      const ids = objects
        .filter((obj) => isObjectInBox(obj, minX, maxX, minZ, maxZ))
        .map((obj) => obj.id);

      if (ids.length > 0) selectMultiple(ids);
      else select(null);
    }

    setDragging(false);
    setDragStart(null);
    setDragEnd(null);
  }

  function placePastedObjects(clickPt: [number, number]) {
    const { addObject, selectMultiple } = useEditorStore.getState();
    const objs = pasteState.objects;
    if (objs.length === 0) return;

    // Compute centroid of copied objects
    let cx = 0, cz = 0;
    for (const obj of objs) { cx += obj.position[0]; cz += obj.position[2]; }
    cx /= objs.length;
    cz /= objs.length;

    // Offset = click point - centroid
    const offsetX = clickPt[0] - cx;
    const offsetZ = clickPt[1] - cz;

    const newIds: string[] = [];
    for (const obj of objs) {
      const clone = JSON.parse(JSON.stringify(obj)) as ObjectType;
      clone.id = uuid();
      clone.name = obj.name + ' Copy';
      clone.position = [obj.position[0] + offsetX, obj.position[1], obj.position[2] + offsetZ];
      if (clone.type === 'wall') {
        (clone as any).start = [(obj as any).start[0] + offsetX, (obj as any).start[1] + offsetZ];
        (clone as any).end = [(obj as any).end[0] + offsetX, (obj as any).end[1] + offsetZ];
      }
      if (clone.type === 'floor') {
        (clone as any).points = (obj as any).points.map((p: [number, number]) => [p[0] + offsetX, p[1] + offsetZ]);
      }
      addObject(clone);
      newIds.push(clone.id);
    }
    selectMultiple(newIds);
    pasteState.active = false;
    pasteState.objects = [];
  }

  // Selection rectangle preview (screen-space would be better but ground-plane works for top view)
  const showRect = dragging && dragStart && dragEnd &&
    (Math.abs(dragEnd[0] - dragStart[0]) > 0.1 || Math.abs(dragEnd[1] - dragStart[1]) > 0.1);

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.01, 0]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {showRect && dragStart && dragEnd && (
        <mesh
          position={[(dragStart[0] + dragEnd[0]) / 2, 0.01, (dragStart[1] + dragEnd[1]) / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[Math.abs(dragEnd[0] - dragStart[0]), Math.abs(dragEnd[1] - dragStart[1])]} />
          <meshBasicMaterial color="#4f9eff" transparent opacity={0.15} side={THREE.DoubleSide} />
        </mesh>
      )}
    </>
  );
}

function isObjectInBox(obj: ObjectType, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  // Check if object's key points are inside the selection box
  if (obj.type === 'wall') {
    const w = obj as WallObject;
    return pointInBox(w.start, minX, maxX, minZ, maxZ) || pointInBox(w.end, minX, maxX, minZ, maxZ);
  } else if (obj.type === 'profile') {
    const p = obj as ProfileObject;
    if (p.points) {
      return p.points.some((pt) => pointInBox([pt[0] + p.position[0], pt[1] + p.position[2]], minX, maxX, minZ, maxZ));
    }
    return pointInBox([p.position[0], p.position[2]], minX, maxX, minZ, maxZ);
  }
  // For other objects, check position
  return obj.position[0] >= minX && obj.position[0] <= maxX &&
    obj.position[2] >= minZ && obj.position[2] <= maxZ;
}

function pointInBox(pt: [number, number], minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  return pt[0] >= minX && pt[0] <= maxX && pt[1] >= minZ && pt[1] <= maxZ;
}

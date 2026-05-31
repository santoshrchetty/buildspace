'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import type { ObjectType } from '@/types';

export function CopyTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const addObject = useEditorStore((s) => s.addObject);
  const selectMultiple = useEditorStore((s) => s.selectMultiple);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  const [count, setCount] = useState(1);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const n = parseInt(e.key);
      if (!isNaN(n) && n >= 1 && n <= 9) setCount(n);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selectedObjs = objects.filter((o) => selectedIds.includes(o.id));

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    if (selectedObjs.length === 0) return;

    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, hit)) return;

    let x = hit.x, z = hit.z;
    if (snapEnabled) {
      x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
    }

    // Compute centroid of selected objects
    let cx = 0, cz = 0;
    for (const obj of selectedObjs) { cx += obj.position[0]; cz += obj.position[2]; }
    cx /= selectedObjs.length;
    cz /= selectedObjs.length;

    // Offset from centroid to click point
    const dx = x - cx;
    const dz = z - cz;

    // Create copies (array)
    const newIds: string[] = [];
    for (let i = 1; i <= count; i++) {
      for (const obj of selectedObjs) {
        const copy = cloneObject(obj, dx * i, dz * i);
        addObject(copy);
        newIds.push(copy.id);
      }
    }
    selectMultiple(newIds);
  }

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
        onPointerDown={handlePointerDown}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {selectedObjs.length === 0
            ? 'Select object(s) first, then click to place copies.'
            : `Click to place ${count > 1 ? count + 'x ' : ''}${selectedObjs.length} object(s). Keys 1-9 = array count.`}
        </div>
      </Html>
    </>
  );
}

function cloneObject(obj: ObjectType, dx: number, dz: number): ObjectType {
  const clone = JSON.parse(JSON.stringify(obj));
  clone.id = uuid();
  clone.name = obj.name + ' Copy';
  clone.position = [obj.position[0] + dx, obj.position[1], obj.position[2] + dz];

  if (clone.type === 'wall') {
    clone.start = [clone.start[0] + dx, clone.start[1] + dz];
    clone.end = [clone.end[0] + dx, clone.end[1] + dz];
  }

  if (clone.type === 'floor') {
    clone.points = clone.points.map((p: [number, number]) => [p[0] + dx, p[1] + dz]);
  }

  return clone;
}

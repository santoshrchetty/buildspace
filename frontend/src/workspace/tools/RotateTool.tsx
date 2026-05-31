'use client';

import { useRef, useState } from 'react';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';

export function RotateTool() {
  const selectedId = useEditorStore((s) => s.selectedId);
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [dragging, setDragging] = useState(false);
  const startX = useRef(0);
  const startRotation = useRef(0);

  const selected = objects.find((o) => o.id === selectedId);

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    if (!selectedId || !selected) return;
    setDragging(true);
    startX.current = e.nativeEvent.clientX;
    startRotation.current = selected.rotation[1];
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (!dragging || !selectedId || !selected) return;
    const dx = e.nativeEvent.clientX - startX.current;
    let newY = startRotation.current + dx * 0.01;
    if (snapEnabled) {
      const snapAngle = Math.PI / 12; // 15 degrees
      newY = Math.round(newY / snapAngle) * snapAngle;
    }
    updateObject(selectedId, {
      rotation: [selected.rotation[0], newY, selected.rotation[2]],
    });
  }

  function handlePointerUp() {
    setDragging(false);
  }

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.01, 0]}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      
    >
      <planeGeometry args={[100, 100]} />
      <meshBasicMaterial transparent opacity={0} />
    </mesh>
  );
}

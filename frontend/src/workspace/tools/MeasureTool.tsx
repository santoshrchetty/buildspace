'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';

export function MeasureTool() {
  const { camera, gl } = useThree();
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const [startPoint, setStartPoint] = useState<[number, number] | null>(null);
  const [endPoint, setEndPoint] = useState<[number, number] | null>(null);
  const [preview, setPreview] = useState<[number, number] | null>(null);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  function getGroundPoint(nativeEvent: PointerEvent): [number, number] | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (raycaster.current.ray.intersectPlane(planeRef.current, hit)) {
      let x = hit.x;
      let z = hit.z;
      if (snapEnabled) {
        x = Math.round(x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
        z = Math.round(z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      }
      return [x, z];
    }
    return null;
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const point = getGroundPoint(e.nativeEvent);
    if (!point) return;

    if (!startPoint || endPoint) {
      // Start new measurement
      setStartPoint(point);
      setEndPoint(null);
      setPreview(null);
    } else {
      // Complete measurement
      setEndPoint(point);
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (!startPoint || endPoint) return;
    const point = getGroundPoint(e.nativeEvent);
    if (point) setPreview(point);
  }

  const measureEnd = endPoint ?? preview;
  let distance = 0;
  if (startPoint && measureEnd) {
    const dx = measureEnd[0] - startPoint[0];
    const dz = measureEnd[1] - startPoint[1];
    distance = Math.sqrt(dx * dx + dz * dz);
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
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Start marker */}
      {startPoint && (
        <mesh position={[startPoint[0], 0.05, startPoint[1]]}>
          <sphereGeometry args={[0.08, 12, 12]} />
          <meshBasicMaterial color="#f59e0b" />
        </mesh>
      )}

      {/* End marker */}
      {measureEnd && startPoint && (
        <>
          <mesh position={[measureEnd[0], 0.05, measureEnd[1]]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <meshBasicMaterial color="#f59e0b" />
          </mesh>

          <Line
            points={[
              [startPoint[0], 0.05, startPoint[1]],
              [measureEnd[0], 0.05, measureEnd[1]],
            ]}
            color="#f59e0b"
            lineWidth={2}
            dashed
            dashSize={0.2}
            gapSize={0.1}
          />

          {/* Distance label */}
          <Html
            position={[
              (startPoint[0] + measureEnd[0]) / 2,
              0.3,
              (startPoint[1] + measureEnd[1]) / 2,
            ]}
            center
          >
            <div className="bg-amber-500 text-white text-xs px-2 py-1 rounded whitespace-nowrap">
              {distance.toFixed(2)} m
            </div>
          </Html>
        </>
      )}
    </>
  );
}

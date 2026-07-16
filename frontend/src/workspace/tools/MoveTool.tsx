'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import { useThree, useFrame, ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Html, Cone, Line } from '@react-three/drei';
import { useEditorStore } from '@/store';
import { getObjectAnchors, findNearestAnchor, getFaceDepth } from '@/engine/snap';
import type { AnchorPoint } from '@/engine/snap';
import { EDITOR } from '@/constants';

type Phase = 'idle' | 'dragging' | 'pick-source' | 'navigate-and-pick-target';

interface FaceArrowData {
  position: [number, number, number];
  direction: [number, number, number];
  rotation: [number, number, number];
}

export function MoveTool() {
  const { camera, gl, scene: threeScene } = useThree();
  const selectedId = useEditorStore((s) => s.selectedId);
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const updateObjectSilent = useEditorStore((s) => s.updateObjectSilent);
  const commitHistory = useEditorStore((s) => s.commitHistory);

  const [phase, setPhase] = useState<Phase>('idle');
  const [dragAxis, setDragAxis] = useState<THREE.Vector3 | null>(null);
  const [dragStart, setDragStart] = useState<THREE.Vector3 | null>(null);
  const [startPos, setStartPos] = useState<[number, number, number] | null>(null);
  const [sourceAnchor, setSourceAnchor] = useState<AnchorPoint | null>(null);
  const childStartPositions = useRef<Map<string, [number, number, number]>>(new Map());
  const sourceObjectRef = useRef<THREE.Object3D | null>(null);
  const raycaster = useRef(new THREE.Raycaster());

  const selected = objects.find((o) => o.id === selectedId);

  // Escape to cancel
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') reset();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Pointer move during drag
  useEffect(() => {
    if (phase !== 'dragging' || !dragAxis || !dragStart || !startPos || !selectedId) return;

    function onPointerMove(e: PointerEvent) {
      const point = projectOnAxis(e, dragAxis!, dragStart!);
      if (!point) return;
      const delta = point.clone().sub(dragStart!);
      const newPos: [number, number, number] = [
        startPos![0] + delta.x,
        startPos![1] + delta.y,
        startPos![2] + delta.z,
      ];
      // If it's a group, move all children from their captured start positions
      const sel = objects.find((o) => o.id === selectedId);
      if (sel?.type === 'group') {
        const grp = sel as import('@/types').GroupObject;
        for (const cid of grp.childIds) {
          const childStart = childStartPositions.current.get(cid);
          if (childStart) {
            updateObjectSilent(cid, { position: [
              childStart[0] + delta.x,
              childStart[1] + delta.y,
              childStart[2] + delta.z,
            ]});
          }
        }
      }
      updateObjectSilent(selectedId!, { position: newPos });
    }

    function onPointerUp() {
      commitHistory();
      setPhase('idle');
      setDragAxis(null);
      setDragStart(null);
      setStartPos(null);
    }

    gl.domElement.addEventListener('pointermove', onPointerMove);
    gl.domElement.addEventListener('pointerup', onPointerUp);
    return () => {
      gl.domElement.removeEventListener('pointermove', onPointerMove);
      gl.domElement.removeEventListener('pointerup', onPointerUp);
    };
  }, [phase, dragAxis, dragStart, startPos, selectedId, updateObject, gl.domElement]);

  function projectOnAxis(e: PointerEvent, axis: THREE.Vector3, origin: THREE.Vector3): THREE.Vector3 | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);

    // Project ray onto the axis line using closest point approach
    const rayOrigin = raycaster.current.ray.origin;
    const rayDir = raycaster.current.ray.direction;

    // Find closest point on axis to the ray
    const w = rayOrigin.clone().sub(origin);
    const a = rayDir.dot(rayDir);
    const b = rayDir.dot(axis);
    const c = axis.dot(axis);
    const d = rayDir.dot(w);
    const ee = axis.dot(w);
    const denom = a * c - b * b;
    if (Math.abs(denom) < 0.0001) return null;

    const t = (b * ee - c * d) / denom;
    const s = (a * ee - b * d) / denom;

    return origin.clone().add(axis.clone().multiplyScalar(s));
  }

  function handleArrowDown(direction: [number, number, number], arrowPos: [number, number, number], e: ThreeEvent<PointerEvent>) {
    if (!selected) return;
    e.stopPropagation();
    const axis = new THREE.Vector3(...direction);
    const origin = new THREE.Vector3(...arrowPos);
    // Capture child start positions to avoid drift from stale closure
    if (selected.type === 'group') {
      const grp = selected as import('@/types').GroupObject;
      childStartPositions.current = new Map(
        grp.childIds.map((cid) => {
          const child = objects.find((o) => o.id === cid);
          return [cid, child ? [...child.position] as [number, number, number] : [0, 0, 0]];
        })
      );
    } else {
      childStartPositions.current = new Map();
    }
    setDragAxis(axis);
    setDragStart(origin);
    setStartPos(selected.position);
    setPhase('dragging');
  }

  // Surface-to-surface snap (right-click or via anchor click)
  function raycast(nativeEvent: PointerEvent, filterFn?: (obj: THREE.Object3D) => boolean) {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);

    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.visible && child.userData?.objectId) {
        if (!filterFn || filterFn(child)) meshes.push(child);
      }
    });

    return raycaster.current.intersectObjects(meshes, false);
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    if (phase === 'pick-source') {
      if (!selectedId || !selected) return;
      const hits = raycast(e.nativeEvent, (obj) => obj.userData?.objectId === selectedId);
      if (hits.length === 0) return;
      e.stopPropagation();
      const anchor = findNearestAnchor(hits[0].point, hits[0].object);
      setSourceAnchor(anchor);
      sourceObjectRef.current = hits[0].object;
      setPhase('navigate-and-pick-target');
    } else if (phase === 'navigate-and-pick-target') {
      if (!selectedId || !selected) return;
      const hits = raycast(e.nativeEvent, (obj) => {
        const id = obj.userData?.objectId;
        return id && id !== selectedId;
      });
      if (hits.length === 0) return;
      e.stopPropagation();
      const targetAnchor = findNearestAnchor(hits[0].point, hits[0].object);
      const newPos = computeFlushPosition(
        selected.position,
        sourceAnchor!,
        sourceObjectRef.current,
        targetAnchor,
        hits[0].object
      );
      updateObject(selectedId, { position: newPos });
      reset();
    } else {
      // In idle phase, try to select an object by clicking
      const hits = raycast(e.nativeEvent);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData?.objectId;
        if (hitId) {
          e.stopPropagation();
          const selectFn = useEditorStore.getState().select;
          selectFn(hitId);
        }
      }
    }
  }

  function reset() {
    setPhase('idle');
    setSourceAnchor(null);
    setDragAxis(null);
    setDragStart(null);
    setStartPos(null);
    sourceObjectRef.current = null;
  }

  return (
    <>
      {/* Transparent interaction plane for surface-to-surface */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.01, 0]}
        onPointerDown={handlePointerDown}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Position display for selected object */}
      {selected && phase === 'idle' && (
        <Html position={selected.position} center style={{ pointerEvents: 'none' }}>
          <div className="bg-black/80 text-white text-[10px] px-2 py-1 rounded whitespace-nowrap -translate-y-8">
            x:{selected.position[0].toFixed(2)} y:{selected.position[1].toFixed(2)} z:{selected.position[2].toFixed(2)}
          </div>
        </Html>
      )}

      {/* Face arrows on selected object */}
      {phase === 'idle' && selectedId && selected && (
        <FaceArrows objectId={selectedId} onArrowDown={handleArrowDown} />
      )}

      {/* Source anchor indicator */}
      {sourceAnchor && (
        <mesh position={sourceAnchor.point} renderOrder={999}>
          <sphereGeometry args={[0.04, 8, 8]} />
          <meshBasicMaterial color="#22c55e" depthTest={false} />
        </mesh>
      )}

      {/* Surface-to-surface: show anchors */}
      {phase === 'pick-source' && selectedId && <AnchorHints objectId={selectedId} />}
      {phase === 'navigate-and-pick-target' && selectedId && (
        <>
          <TargetHints excludeId={selectedId} />
          <Html center position={[0, 4, 0]}>
            <div className="bg-black/80 text-white text-sm px-4 py-2 rounded-lg whitespace-nowrap pointer-events-none">
              Click target surface. Esc to cancel.
            </div>
          </Html>
        </>
      )}
    </>
  );
}

// --- Face Arrows Component ---

function FaceArrows({ objectId, onArrowDown }: {
  objectId: string;
  onArrowDown: (dir: [number, number, number], pos: [number, number, number], e: ThreeEvent<PointerEvent>) => void;
}) {
  const { scene: threeScene } = useThree();
  const [arrows, setArrows] = useState<FaceArrowData[]>([]);
  const objects = useEditorStore((s) => s.scene.objects);
  const obj = objects.find((o) => o.id === objectId);
  const posKey = obj ? obj.position.join(',') : '';

  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      let mesh: THREE.Object3D | null = null;
      threeScene.traverse((child) => {
        if (child.userData?.objectId === objectId) mesh = child;
      });
      if (!mesh) return;

      const box = new THREE.Box3().setFromObject(mesh);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);

      const OFFSET = 0.3;
      const faces: FaceArrowData[] = [
        { position: [center.x + size.x / 2 + OFFSET, center.y, center.z], direction: [1, 0, 0], rotation: [0, 0, -Math.PI / 2] },
        { position: [center.x - size.x / 2 - OFFSET, center.y, center.z], direction: [-1, 0, 0], rotation: [0, 0, Math.PI / 2] },
        { position: [center.x, center.y + size.y / 2 + OFFSET, center.z], direction: [0, 1, 0], rotation: [0, 0, 0] },
        { position: [center.x, center.y - size.y / 2 - OFFSET, center.z], direction: [0, -1, 0], rotation: [Math.PI, 0, 0] },
        { position: [center.x, center.y, center.z + size.z / 2 + OFFSET], direction: [0, 0, 1], rotation: [Math.PI / 2, 0, 0] },
        { position: [center.x, center.y, center.z - size.z / 2 - OFFSET], direction: [0, 0, -1], rotation: [-Math.PI / 2, 0, 0] },
      ];
      setArrows(faces);
    });
    return () => cancelAnimationFrame(timer);
  }, [objectId, threeScene, posKey]);

  const colors: Record<number, string> = { 0: '#ef4444', 1: '#ef4444', 2: '#22c55e', 3: '#22c55e', 4: '#3b82f6', 5: '#3b82f6' };

  return (
    <>
      {arrows.map((arrow, i) => (
        <group key={i} position={arrow.position} rotation={arrow.rotation}>
          <mesh
            renderOrder={999}
            onPointerDown={(e) => {
              e.stopPropagation();
              onArrowDown(arrow.direction, arrow.position, e);
            }}
          >
            <coneGeometry args={[0.08, 0.25, 8]} />
            <meshBasicMaterial color={colors[i]} depthTest={false} />
          </mesh>
          {/* Shaft line */}
          <mesh position={[0, -0.2, 0]} renderOrder={999}>
            <cylinderGeometry args={[0.02, 0.02, 0.2, 6]} />
            <meshBasicMaterial color={colors[i]} depthTest={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}

// --- Flush position computation ---

function computeFlushPosition(
  currentPos: [number, number, number],
  sourceAnchor: AnchorPoint,
  sourceObject: THREE.Object3D | null,
  targetAnchor: AnchorPoint,
  targetObject: THREE.Object3D
): [number, number, number] {
  if (sourceAnchor.type === 'face' && targetAnchor.type === 'face' && sourceObject) {
    const sourceDepth = getFaceDepth(sourceAnchor, sourceObject);
    const targetNormal = new THREE.Vector3(...targetAnchor.normal);
    return [
      targetAnchor.point[0] + targetNormal.x * sourceDepth,
      targetAnchor.point[1] + targetNormal.y * sourceDepth,
      targetAnchor.point[2] + targetNormal.z * sourceDepth,
    ];
  }

  if (sourceAnchor.type === 'face' && sourceObject) {
    const sourceDepth = getFaceDepth(sourceAnchor, sourceObject);
    const sourceNormal = new THREE.Vector3(...sourceAnchor.normal);
    return [
      targetAnchor.point[0] - sourceNormal.x * sourceDepth,
      targetAnchor.point[1] - sourceNormal.y * sourceDepth,
      targetAnchor.point[2] - sourceNormal.z * sourceDepth,
    ];
  }

  const offset: [number, number, number] = [
    sourceAnchor.point[0] - currentPos[0],
    sourceAnchor.point[1] - currentPos[1],
    sourceAnchor.point[2] - currentPos[2],
  ];
  return [
    targetAnchor.point[0] - offset[0],
    targetAnchor.point[1] - offset[1],
    targetAnchor.point[2] - offset[2],
  ];
}

// --- Anchor Hints ---

function AnchorHints({ objectId }: { objectId: string }) {
  const { scene: threeScene } = useThree();
  const [anchors, setAnchors] = useState<AnchorPoint[]>([]);
  const objects = useEditorStore((s) => s.scene.objects);
  const obj = objects.find((o) => o.id === objectId);
  const posKey = obj ? obj.position.join(',') : '';

  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      let mesh: THREE.Object3D | null = null;
      threeScene.traverse((child) => {
        if (child.userData?.objectId === objectId) mesh = child;
      });
      if (mesh) setAnchors(getObjectAnchors(mesh));
    });
    return () => cancelAnimationFrame(timer);
  }, [objectId, threeScene, posKey]);

  const colorMap = { corner: '#22c55e', edge: '#f59e0b', face: '#4f9eff', center: '#a855f7' };

  return (
    <>
      {anchors.map((a, i) => (
        <mesh key={i} position={a.point} renderOrder={999}>
          <sphereGeometry args={[0.03, 8, 8]} />
          <meshBasicMaterial color={colorMap[a.type]} depthTest={false} />
        </mesh>
      ))}
    </>
  );
}

function TargetHints({ excludeId }: { excludeId: string }) {
  const { scene: threeScene } = useThree();
  const [anchors, setAnchors] = useState<AnchorPoint[]>([]);
  const objects = useEditorStore((s) => s.scene.objects);
  const posKeys = objects.map((o) => o.position.join(',')).join('|');

  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      const all: AnchorPoint[] = [];
      threeScene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && child.userData?.objectId && child.userData.objectId !== excludeId) {
          all.push(...getObjectAnchors(child));
        }
      });
      setAnchors(all);
    });
    return () => cancelAnimationFrame(timer);
  }, [excludeId, threeScene, posKeys]);

  const colorMap = { corner: '#22c55e', edge: '#f59e0b', face: '#4f9eff', center: '#a855f7' };

  return (
    <>
      {anchors.map((a, i) => (
        <mesh key={i} position={a.point} renderOrder={999}>
          <sphereGeometry args={[0.025, 8, 8]} />
          <meshBasicMaterial color={colorMap[a.type]} depthTest={false} transparent opacity={0.8} />
        </mesh>
      ))}
    </>
  );
}

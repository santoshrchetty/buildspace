'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import type { WallObject } from '@/types';

const PICK_THRESHOLD = 0.6;

type Phase = 'pick-wall' | 'pick-cut';

export function WallTrimTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const addObject = useEditorStore((s) => s.addObject);
  const raycaster = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  const [phase, setPhase] = useState<Phase>('pick-wall');
  const [wallId, setWallId] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setWallId(null); setPhase('pick-wall'); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function getHitPoint(e: PointerEvent): [number, number] | null {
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
    e.stopPropagation();
    const pt = getHitPoint(e.nativeEvent);
    if (!pt) return;

    if (phase === 'pick-wall') {
      // Find nearest wall
      const nearest = findNearestWall(pt);
      if (!nearest) return;
      setWallId(nearest.id);
      setPhase('pick-cut');
    } else if (phase === 'pick-cut' && wallId) {
      const wall = objects.find((o) => o.id === wallId) as WallObject | undefined;
      if (!wall) { reset(); return; }

      // Find where the click is on the wall (t parameter)
      const hitT = projectOnSeg(pt, wall.start, wall.end);

      // Find intersections with other walls
      const otherWalls = objects.filter((o) => o.type === 'wall' && o.id !== wallId) as WallObject[];
      const intersections: number[] = [];
      for (const other of otherWalls) {
        const ix = segSegIntersection(wall.start, wall.end, other.start, other.end);
        if (ix) intersections.push(ix.t);
      }

      if (intersections.length > 0) {
        // Trim to nearest intersections on each side of click
        let left = 0, right = 1;
        for (const t of intersections) {
          if (t < hitT && t > left) left = t;
          if (t > hitT && t < right) right = t;
        }

        // Remove the clicked segment, keep the rest
        const keepLeft = left > 0.01;
        const keepRight = right < 0.99;

        if (keepLeft && keepRight) {
          // Split wall into two
          const leftEnd = lerp2(wall.start, wall.end, left);
          const rightStart = lerp2(wall.start, wall.end, right);

          updateObject(wall.id, { end: leftEnd });

          const newWall: WallObject = {
            id: uuid(),
            type: 'wall',
            name: 'Wall (trim)',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            start: rightStart,
            end: wall.end,
            height: wall.height,
            thickness: wall.thickness,
            visible: true,
            locked: false,
          };
          addObject(newWall);
        } else if (keepLeft) {
          const newEnd = lerp2(wall.start, wall.end, left);
          updateObject(wall.id, { end: newEnd });
        } else if (keepRight) {
          const newStart = lerp2(wall.start, wall.end, right);
          updateObject(wall.id, { start: newStart });
        } else {
          deleteObject(wall.id);
        }
      } else {
        // No intersections — split wall at click point
        if (hitT > 0.05 && hitT < 0.95) {
          const midPt = lerp2(wall.start, wall.end, hitT);

          // Shorten original wall to [start, midPt]
          updateObject(wall.id, { end: midPt });

          // Create new wall from [midPt, end]
          const newWall: WallObject = {
            id: uuid(),
            type: 'wall',
            name: 'Wall (split)',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            start: midPt,
            end: wall.end,
            height: wall.height,
            thickness: wall.thickness,
            visible: true,
            locked: false,
          };
          addObject(newWall);
        }
      }

      reset();
    }
  }

  function reset() {
    setWallId(null);
    setPhase('pick-wall');
  }

  function findNearestWall(pt: [number, number]): WallObject | null {
    let best: WallObject | null = null;
    let bestDist = PICK_THRESHOLD;
    for (const obj of objects) {
      if (obj.type !== 'wall') continue;
      const w = obj as WallObject;
      const d = ptSegDist(pt, w.start, w.end);
      if (d < bestDist) { bestDist = d; best = w; }
    }
    return best;
  }

  // Highlight selected wall
  const wall = wallId ? objects.find((o) => o.id === wallId) as WallObject | undefined : null;

  const instruction = phase === 'pick-wall'
    ? 'Click a wall to trim/split'
    : 'Click where to cut. Trims at intersections with other walls.';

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

      {wall && (
        <Line
          points={[[wall.start[0], 0.05, wall.start[1]], [wall.end[0], 0.05, wall.end[1]]]}
          color="#ef4444"
          lineWidth={4}
        />
      )}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {instruction} Esc to cancel.
        </div>
      </Html>
    </>
  );
}

// --- Geometry helpers ---

function segSegIntersection(a1: [number, number], a2: [number, number], b1: [number, number], b2: [number, number]): { t: number } | null {
  const dx1 = a2[0] - a1[0], dy1 = a2[1] - a1[1];
  const dx2 = b2[0] - b1[0], dy2 = b2[1] - b1[1];
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-10) return null;
  const t = ((b1[0] - a1[0]) * dy2 - (b1[1] - a1[1]) * dx2) / denom;
  const u = ((b1[0] - a1[0]) * dy1 - (b1[1] - a1[1]) * dx1) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t };
}

function projectOnSeg(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-10) return 0;
  return Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
}

function ptSegDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const t = projectOnSeg(p, a, b);
  const proj: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return Math.sqrt((p[0] - proj[0]) ** 2 + (p[1] - proj[1]) ** 2);
}

function lerp2(a: [number, number], b: [number, number], t: number): [number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

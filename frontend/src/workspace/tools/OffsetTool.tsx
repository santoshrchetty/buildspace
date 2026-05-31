'use client';

import { useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { offsetDistance } from '@/components/ToolOptions';
import type { ProfileObject, WallObject } from '@/types';

type Phase = 'pick' | 'side';

export function OffsetTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  const [phase, setPhase] = useState<Phase>('pick');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [previewPts, setPreviewPts] = useState<[number, number][] | null>(null);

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
    e.stopPropagation();
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    if (phase === 'pick') {
      // Find nearest line or wall
      const found = findNearest(pt);
      if (!found) return;
      setTargetId(found);
      setPhase('side');
    } else if (phase === 'side' && targetId) {
      // Determine which side and create offset
      createOffset(targetId, pt);
      setPhase('pick');
      setTargetId(null);
      setPreviewPts(null);
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    if (phase !== 'side' || !targetId) return;
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    // Show preview of offset
    const obj = objects.find((o) => o.id === targetId);
    if (!obj) return;

    const offsetPts = computeOffset(obj, pt, offsetDistance);
    setPreviewPts(offsetPts);
  }

  function findNearest(pt: [number, number]): string | null {
    let bestId: string | null = null;
    let bestDist = 0.8;

    for (const obj of objects) {
      if (obj.type === 'wall') {
        const w = obj as WallObject;
        const d = ptSegDist(pt, w.start, w.end);
        if (d < bestDist) { bestDist = d; bestId = obj.id; }
      } else if (obj.type === 'profile') {
        const p = obj as ProfileObject;
        if (p.points && p.points.length >= 2) {
          const count = p.closed ? p.points.length : p.points.length - 1;
          for (let i = 0; i < count; i++) {
            const j = (i + 1) % p.points.length;
            const a: [number, number] = [p.points[i][0] + p.position[0], p.points[i][1] + p.position[2]];
            const b: [number, number] = [p.points[j][0] + p.position[0], p.points[j][1] + p.position[2]];
            const d = ptSegDist(pt, a, b);
            if (d < bestDist) { bestDist = d; bestId = obj.id; }
          }
        }
      }
    }
    return bestId;
  }

  function computeOffset(obj: any, clickPt: [number, number], distance: number): [number, number][] {
    if (obj.type === 'wall') {
      const wall = obj as WallObject;
      const [nx, nz] = getLineSide(wall.start, wall.end, clickPt, distance);
      return [
        [wall.start[0] + nx, wall.start[1] + nz],
        [wall.end[0] + nx, wall.end[1] + nz],
      ];
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      if (!p.points || p.points.length < 2) return [];

      const worldPts: [number, number][] = p.points.map((pt) => [pt[0] + p.position[0], pt[1] + p.position[2]]);

      if (!p.closed && worldPts.length === 2) {
        // Simple 2-point line
        const [nx, nz] = getLineSide(worldPts[0], worldPts[1], clickPt, distance);
        return [
          [worldPts[0][0] + nx, worldPts[0][1] + nz],
          [worldPts[1][0] + nx, worldPts[1][1] + nz],
        ];
      }

      // Multi-point: offset each segment
      const sign = getSide(worldPts, clickPt);
      return offsetPoints(worldPts, distance * sign, !!p.closed);
    }
    return [];
  }

  function createOffset(id: string, clickPt: [number, number]) {
    const obj = objects.find((o) => o.id === id);
    if (!obj) return;

    if (obj.type === 'wall') {
      const wall = obj as WallObject;
      const [nx, nz] = getLineSide(wall.start, wall.end, clickPt, offsetDistance);
      const newWall: WallObject = {
        id: uuid(),
        type: 'wall',
        name: 'Wall (offset)',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        start: [wall.start[0] + nx, wall.start[1] + nz],
        end: [wall.end[0] + nx, wall.end[1] + nz],
        height: wall.height,
        thickness: wall.thickness,
        visible: true,
        locked: false,
      };
      addObject(newWall);
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      if (!p.points || p.points.length < 2) return;

      const worldPts: [number, number][] = p.points.map((pt) => [pt[0] + p.position[0], pt[1] + p.position[2]]);
      let newWorldPts: [number, number][];

      if (!p.closed && worldPts.length === 2) {
        const [nx, nz] = getLineSide(worldPts[0], worldPts[1], clickPt, offsetDistance);
        newWorldPts = [
          [worldPts[0][0] + nx, worldPts[0][1] + nz],
          [worldPts[1][0] + nx, worldPts[1][1] + nz],
        ];
      } else {
        const sign = getSide(worldPts, clickPt);
        newWorldPts = offsetPoints(worldPts, offsetDistance * sign, !!p.closed);
      }

      // Convert back to local coords (same center as original)
      const localPts: [number, number][] = newWorldPts.map((pt) => [pt[0] - p.position[0], pt[1] - p.position[2]]);

      const newProfile: ProfileObject = {
        id: uuid(),
        type: 'profile',
        shape: 'polygon',
        name: p.name + ' (offset)',
        position: [...p.position],
        rotation: [...p.rotation],
        scale: [...p.scale],
        points: localPts,
        closed: p.closed,
        extrudeHeight: p.extrudeHeight,
        visible: true,
        locked: false,
      };
      addObject(newProfile);
    }
  }

  // Preview line
  const previewLine: [number, number, number][] = previewPts
    ? previewPts.map((p) => [p[0], 0.03, p[1]] as [number, number, number])
    : [];

  const instructions = phase === 'pick'
    ? `Click a line or wall to offset (${offsetDistance.toFixed(2)}m)`
    : `Click the side for offset (${offsetDistance.toFixed(2)}m)`;

  return (
    <>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {previewLine.length >= 2 && (
        <Line points={previewLine} color="#f59e0b" lineWidth={2} dashed dashSize={0.15} gapSize={0.1} />
      )}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {instructions}
        </div>
      </Html>
    </>
  );
}

// --- Helpers ---

/** Get perpendicular offset vector pointing toward clickPt side */
function getLineSide(a: [number, number], b: [number, number], clickPt: [number, number], dist: number): [number, number] {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < 0.001) return [0, 0];

  // Perpendicular normal
  let nx = -dz / len;
  let nz = dx / len;

  // Check which side the click is on
  const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dot = (clickPt[0] - mid[0]) * nx + (clickPt[1] - mid[1]) * nz;
  if (dot < 0) { nx = -nx; nz = -nz; }

  return [nx * dist, nz * dist];
}

/** Determine which side of a polygon the click is on (+1 or -1) */
function getSide(pts: [number, number][], clickPt: [number, number]): number {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const clickDist = Math.sqrt((clickPt[0] - cx) ** 2 + (clickPt[1] - cz) ** 2);
  const ptDist = Math.sqrt((pts[0][0] - cx) ** 2 + (pts[0][1] - cz) ** 2);
  return clickDist > ptDist ? 1 : -1;
}

/** Simple parallel offset for polyline points */
function offsetPoints(pts: [number, number][], dist: number, closed: boolean): [number, number][] {
  const n = pts.length;
  const result: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const prev = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
    const next = closed ? (i + 1) % n : Math.min(n - 1, i + 1);

    const dx1 = pts[i][0] - pts[prev][0], dz1 = pts[i][1] - pts[prev][1];
    const dx2 = pts[next][0] - pts[i][0], dz2 = pts[next][1] - pts[i][1];

    const len1 = Math.sqrt(dx1 * dx1 + dz1 * dz1);
    const len2 = Math.sqrt(dx2 * dx2 + dz2 * dz2);

    const n1x = len1 > 0.001 ? -dz1 / len1 : 0;
    const n1z = len1 > 0.001 ? dx1 / len1 : 0;
    const n2x = len2 > 0.001 ? -dz2 / len2 : 0;
    const n2z = len2 > 0.001 ? dx2 / len2 : 0;

    let nx = (n1x + n2x) / 2;
    let nz = (n1z + n2z) / 2;
    const nLen = Math.sqrt(nx * nx + nz * nz);
    if (nLen > 0.001) { nx /= nLen; nz /= nLen; }

    result.push([pts[i][0] + nx * dist, pts[i][1] + nz * dist]);
  }

  return result;
}

function ptSegDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return Math.sqrt((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.sqrt((p[0] - (a[0] + dx * t)) ** 2 + (p[1] - (a[1] + dy * t)) ** 2);
}

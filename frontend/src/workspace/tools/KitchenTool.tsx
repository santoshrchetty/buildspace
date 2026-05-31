'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import type { PrimitiveObject, WallObject } from '@/types';

// Standard kitchen dimensions (meters)
const LOWER_HEIGHT = 0.85;
const LOWER_DEPTH = 0.6;
const GRANITE_THICKNESS = 0.04;
const GRANITE_OVERHANG = 0.03;
const UPPER_HEIGHT = 0.7;
const UPPER_DEPTH = 0.35;
const UPPER_BOTTOM = 1.4; // bottom of upper cabinet from floor
const MODULE_WIDTH = 0.6; // standard module width
const CORNER_SIZE = 0.6; // corner unit size

export function KitchenTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const raycaster = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  const [selectedWallIds, setSelectedWallIds] = useState<string[]>([]);
  const [generated, setGenerated] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setSelectedWallIds([]); setGenerated(false); }
      if (e.key === 'Enter' && selectedWallIds.length >= 1 && !generated) {
        generateKitchen();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedWallIds, generated]);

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
    if (generated) return;

    const pt = getHitPoint(e.nativeEvent);
    if (!pt) return;

    // Find nearest wall
    const wall = findNearestWall(pt, objects);
    if (!wall) return;

    if (!selectedWallIds.includes(wall.id)) {
      setSelectedWallIds([...selectedWallIds, wall.id]);
    }
  }

  function generateKitchen() {
    const walls = selectedWallIds
      .map((id) => objects.find((o) => o.id === id) as WallObject | undefined)
      .filter(Boolean) as WallObject[];

    if (walls.length === 0) return;

    // Order walls to form a continuous path
    const orderedWalls = orderWalls(walls);

    // Generate modules along each wall
    for (let wi = 0; wi < orderedWalls.length; wi++) {
      const wall = orderedWalls[wi];
      const dx = wall.end[0] - wall.start[0];
      const dz = wall.end[1] - wall.start[1];
      const wallLen = Math.sqrt(dx * dx + dz * dz);
      const angle = Math.atan2(dz, dx);

      // Normal pointing inward (toward room)
      const nx = -dz / wallLen;
      const nz = dx / wallLen;

      // Number of modules that fit
      const numModules = Math.floor(wallLen / MODULE_WIDTH);
      const startOffset = (wallLen - numModules * MODULE_WIDTH) / 2;

      for (let i = 0; i < numModules; i++) {
        const t = (startOffset + MODULE_WIDTH / 2 + i * MODULE_WIDTH) / wallLen;
        const x = wall.start[0] + dx * t;
        const z = wall.start[1] + dz * t;

        // Lower cabinet
        const lowerOffset = LOWER_DEPTH / 2 + wall.thickness / 2;
        addObject(createBox(
          `Lower ${i + 1}`,
          [x + nx * lowerOffset, LOWER_HEIGHT / 2, z + nz * lowerOffset],
          [0, -angle, 0],
          { width: MODULE_WIDTH - 0.01, height: LOWER_HEIGHT, depth: LOWER_DEPTH },
          '#D4A574'
        ));

        // Granite counter
        const graniteOffset = (LOWER_DEPTH + GRANITE_OVERHANG) / 2 + wall.thickness / 2;
        addObject(createBox(
          `Granite ${i + 1}`,
          [x + nx * graniteOffset, LOWER_HEIGHT + GRANITE_THICKNESS / 2, z + nz * graniteOffset],
          [0, -angle, 0],
          { width: MODULE_WIDTH - 0.005, height: GRANITE_THICKNESS, depth: LOWER_DEPTH + GRANITE_OVERHANG * 2 },
          '#1a1a1a'
        ));

        // Upper cabinet
        const upperOffset = UPPER_DEPTH / 2 + wall.thickness / 2;
        addObject(createBox(
          `Upper ${i + 1}`,
          [x + nx * upperOffset, UPPER_BOTTOM + UPPER_HEIGHT / 2, z + nz * upperOffset],
          [0, -angle, 0],
          { width: MODULE_WIDTH - 0.01, height: UPPER_HEIGHT, depth: UPPER_DEPTH },
          '#A0522D'
        ));
      }

      // Corner unit if there's a next wall
      if (wi < orderedWalls.length - 1) {
        const nextWall = orderedWalls[wi + 1];
        // Find the shared corner point
        const corner = findCornerPoint(wall, nextWall);
        if (corner) {
          const cornerOffset = LOWER_DEPTH / 2 + wall.thickness / 2;
          // Diagonal corner — average of both wall normals
          const ndx = nextWall.end[0] - nextWall.start[0];
          const ndz = nextWall.end[1] - nextWall.start[1];
          const nLen = Math.sqrt(ndx * ndx + ndz * ndz);
          const nnx = -ndz / nLen;
          const nnz = ndx / nLen;
          const avgNx = (nx + nnx) / 2;
          const avgNz = (nz + nnz) / 2;
          const avgAngle = Math.atan2(avgNx + avgNz, avgNx - avgNz);

          // Lower corner
          addObject(createBox(
            'Corner Lower',
            [corner[0] + avgNx * cornerOffset, LOWER_HEIGHT / 2, corner[1] + avgNz * cornerOffset],
            [0, -avgAngle, 0],
            { width: CORNER_SIZE, height: LOWER_HEIGHT, depth: CORNER_SIZE },
            '#C4955A'
          ));

          // Corner granite
          addObject(createBox(
            'Corner Granite',
            [corner[0] + avgNx * cornerOffset, LOWER_HEIGHT + GRANITE_THICKNESS / 2, corner[1] + avgNz * cornerOffset],
            [0, -avgAngle, 0],
            { width: CORNER_SIZE + GRANITE_OVERHANG, height: GRANITE_THICKNESS, depth: CORNER_SIZE + GRANITE_OVERHANG },
            '#1a1a1a'
          ));

          // Upper corner
          addObject(createBox(
            'Corner Upper',
            [corner[0] + avgNx * (UPPER_DEPTH / 2 + wall.thickness / 2), UPPER_BOTTOM + UPPER_HEIGHT / 2, corner[1] + avgNz * (UPPER_DEPTH / 2 + wall.thickness / 2)],
            [0, -avgAngle, 0],
            { width: CORNER_SIZE, height: UPPER_HEIGHT, depth: CORNER_SIZE },
            '#8B4513'
          ));
        }
      }
    }

    setGenerated(true);
  }

  // Highlight selected walls
  const wallLines: { start: [number, number]; end: [number, number] }[] = [];
  for (const id of selectedWallIds) {
    const w = objects.find((o) => o.id === id) as WallObject | undefined;
    if (w) wallLines.push({ start: w.start, end: w.end });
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

      {wallLines.map((line, i) => (
        <Line
          key={i}
          points={[[line.start[0], 0.05, line.start[1]], [line.end[0], 0.05, line.end[1]]]}
          color="#f59e0b"
          lineWidth={4}
        />
      ))}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {generated
            ? 'Kitchen generated! Press Esc to reset.'
            : selectedWallIds.length === 0
              ? 'Click walls to define kitchen layout (L, U, or straight). Enter to generate.'
              : `${selectedWallIds.length} wall(s) selected. Click more or Enter to generate kitchen.`}
        </div>
      </Html>
    </>
  );
}

// --- Helpers ---

function createBox(
  name: string,
  position: [number, number, number],
  rotation: [number, number, number],
  dimensions: { width: number; height: number; depth: number },
  color: string
): PrimitiveObject {
  return {
    id: uuid(),
    type: 'box',
    name,
    position,
    rotation,
    scale: [1, 1, 1],
    dimensions,
    visible: true,
    locked: false,
  };
}

function orderWalls(walls: WallObject[]): WallObject[] {
  if (walls.length <= 1) return walls;

  // Simple ordering: find connected walls by matching endpoints
  const ordered: WallObject[] = [walls[0]];
  const remaining = walls.slice(1);

  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let found = false;

    for (let i = 0; i < remaining.length; i++) {
      const w = remaining[i];
      if (endpointsClose(last.end, w.start) || endpointsClose(last.end, w.end) ||
          endpointsClose(last.start, w.start) || endpointsClose(last.start, w.end)) {
        // Orient so it connects
        if (endpointsClose(last.end, w.end)) {
          // Flip w
          remaining[i] = { ...w, start: w.end, end: w.start };
        } else if (endpointsClose(last.start, w.start)) {
          // Flip last and w
          ordered[ordered.length - 1] = { ...last, start: last.end, end: last.start };
        } else if (endpointsClose(last.start, w.end)) {
          ordered[ordered.length - 1] = { ...last, start: last.end, end: last.start };
          remaining[i] = { ...w, start: w.end, end: w.start };
        }
        ordered.push(remaining[i]);
        remaining.splice(i, 1);
        found = true;
        break;
      }
    }

    if (!found) {
      // Can't connect, just append
      ordered.push(remaining.shift()!);
    }
  }

  return ordered;
}

function findCornerPoint(wall1: WallObject, wall2: WallObject): [number, number] | null {
  if (endpointsClose(wall1.end, wall2.start)) return wall1.end;
  if (endpointsClose(wall1.end, wall2.end)) return wall1.end;
  if (endpointsClose(wall1.start, wall2.start)) return wall1.start;
  if (endpointsClose(wall1.start, wall2.end)) return wall1.start;
  return null;
}

function endpointsClose(a: [number, number], b: [number, number]): boolean {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) < 0.3;
}

function findNearestWall(pt: [number, number], objects: any[]): WallObject | null {
  let best: WallObject | null = null;
  let bestDist = 0.8;
  for (const obj of objects) {
    if (obj.type !== 'wall') continue;
    const w = obj as WallObject;
    const d = ptSegDist(pt, w.start, w.end);
    if (d < bestDist) { bestDist = d; best = w; }
  }
  return best;
}

function ptSegDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return Math.sqrt((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.sqrt((p[0] - (a[0] + dx * t)) ** 2 + (p[1] - (a[1] + dy * t)) ** 2);
}

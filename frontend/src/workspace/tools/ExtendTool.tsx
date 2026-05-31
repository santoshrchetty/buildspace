'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { WallObject, ProfileObject, ObjectType } from '@/types';

const PICK_THRESHOLD = 0.5;

export function ExtendTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const raycaster = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  const [boundaryIds, setBoundaryIds] = useState<string[]>([]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setBoundaryIds([]);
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
    const hitPoint = getHitPoint(e.nativeEvent);
    if (!hitPoint) return;

    // Shift+click = select boundary
    if (e.nativeEvent.shiftKey) {
      const nearest = findNearestEdge(hitPoint, objects);
      if (nearest && nearest.dist < PICK_THRESHOLD) {
        if (!boundaryIds.includes(nearest.objectId)) {
          setBoundaryIds([...boundaryIds, nearest.objectId]);
        }
      }
      return;
    }

    // Normal click = extend the nearest line toward boundaries
    const nearest = findNearestEdge(hitPoint, objects, boundaryIds);
    if (!nearest || nearest.dist > PICK_THRESHOLD) return;

    const obj = objects.find((o) => o.id === nearest.objectId);
    if (!obj) return;

    // Get boundaries (if none selected, use all other edges)
    const boundaries = boundaryIds.length > 0
      ? getEdgesFromIds(objects, boundaryIds)
      : getAllOtherEdges(objects, nearest.objectId);

    if (obj.type === 'wall') {
      extendWall(obj as WallObject, hitPoint, boundaries);
    } else if (obj.type === 'profile') {
      extendProfile(obj as ProfileObject, hitPoint, boundaries);
    }
  }

  function extendWall(wall: WallObject, hitPoint: [number, number], boundaries: [[number, number], [number, number]][]) {
    const hitT = projectOnSeg(hitPoint, wall.start, wall.end);
    const extendStart = hitT < 0.5; // clicked closer to start = extend start, else extend end

    const intersection = findRayBoundaryHit(
      extendStart ? wall.start : wall.end,
      extendStart ? wall.end : wall.start,
      boundaries,
      extendStart
    );
    if (!intersection) return;

    if (extendStart) {
      updateObject(wall.id, { start: intersection });
    } else {
      updateObject(wall.id, { end: intersection });
    }
  }

  function extendProfile(profile: ProfileObject, hitPoint: [number, number], boundaries: [[number, number], [number, number]][]) {
    if (!profile.points || profile.points.length < 2 || profile.closed) return;

    const worldPts: [number, number][] = profile.points.map((p) => [
      p[0] + profile.position[0], p[1] + profile.position[2],
    ]);

    const startPt = worldPts[0];
    const endPt = worldPts[worldPts.length - 1];

    // Determine which end to extend based on click proximity
    const dStart = dist(hitPoint, startPt);
    const dEnd = dist(hitPoint, endPt);
    const extendStart = dStart < dEnd;

    let intersection: [number, number] | null;

    if (extendStart) {
      // Extend start in the direction from points[1] → points[0]
      intersection = findRayBoundaryHit(startPt, worldPts[1], boundaries, true);
      if (!intersection) return;

      const newLocal: [number, number] = [intersection[0] - profile.position[0], intersection[1] - profile.position[2]];
      const newPts = [newLocal, ...profile.points.slice(1)];
      updateObject(profile.id, { points: newPts });
    } else {
      // Extend end in the direction from points[n-2] → points[n-1]
      intersection = findRayBoundaryHit(endPt, worldPts[worldPts.length - 2], boundaries, true);
      if (!intersection) return;

      const newLocal: [number, number] = [intersection[0] - profile.position[0], intersection[1] - profile.position[2]];
      const newPts = [...profile.points.slice(0, -1), newLocal];
      updateObject(profile.id, { points: newPts });
    }
  }

  // Boundary highlights
  const boundaryLines: { a: [number, number]; b: [number, number] }[] = [];
  for (const id of boundaryIds) {
    const obj = objects.find((o) => o.id === id);
    if (!obj) continue;
    if (obj.type === 'wall') {
      const w = obj as WallObject;
      boundaryLines.push({ a: w.start, b: w.end });
    } else if (obj.type === 'profile') {
      const edges = getProfileWorldEdges(obj as ProfileObject);
      for (const e of edges) boundaryLines.push({ a: e[0], b: e[1] });
    }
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

      {boundaryLines.map((line, i) => (
        <Line
          key={i}
          points={[[line.a[0], 0.04, line.a[1]], [line.b[0], 0.04, line.b[1]]]}
          color="#22c55e"
          lineWidth={3}
        />
      ))}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {boundaryIds.length === 0
            ? 'Click near a line end to extend (auto). Shift+click to select boundaries.'
            : `${boundaryIds.length} boundary(s). Click a line to extend to boundary. Esc to reset.`}
        </div>
      </Html>
    </>
  );
}

// --- Core: extend a ray from a point in a direction until it hits a boundary ---

function findRayBoundaryHit(
  from: [number, number],
  toward: [number, number],
  boundaries: [[number, number], [number, number]][],
  extendFromStart: boolean
): [number, number] | null {
  // Direction: from "from" away from "toward"
  const dx = from[0] - toward[0];
  const dz = from[1] - toward[1];
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < 0.001) return null;

  const dirX = dx / len;
  const dirZ = dz / len;

  // Cast a long ray from "from" in the direction
  const rayEnd: [number, number] = [from[0] + dirX * 100, from[1] + dirZ * 100];

  let bestT = Infinity;
  let bestPt: [number, number] | null = null;

  for (const [a, b] of boundaries) {
    const ix = rayIntersect(from, rayEnd, a, b);
    if (ix && ix.t > 0.001 && ix.t < bestT) {
      bestT = ix.t;
      bestPt = ix.point;
    }
  }

  return bestPt;
}

function rayIntersect(
  r1: [number, number], r2: [number, number],
  s1: [number, number], s2: [number, number]
): { t: number; point: [number, number] } | null {
  const dx1 = r2[0] - r1[0], dy1 = r2[1] - r1[1];
  const dx2 = s2[0] - s1[0], dy2 = s2[1] - s1[1];
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-10) return null;
  const t = ((s1[0] - r1[0]) * dy2 - (s1[1] - r1[1]) * dx2) / denom;
  const u = ((s1[0] - r1[0]) * dy1 - (s1[1] - r1[1]) * dx1) / denom;
  if (t < 0 || u < 0 || u > 1) return null; // ray goes forward, segment bounded
  return { t, point: [r1[0] + dx1 * t, r1[1] + dy1 * t] };
}

// --- Helpers ---

function findNearestEdge(point: [number, number], objects: ObjectType[], excludeIds?: string[]) {
  let best: { objectId: string; edgeIdx: number; dist: number } | null = null;
  for (const obj of objects) {
    if (excludeIds && excludeIds.includes(obj.id)) continue;
    if (obj.type === 'wall') {
      const w = obj as WallObject;
      const d = ptSegDist(point, w.start, w.end);
      if (!best || d < best.dist) best = { objectId: obj.id, edgeIdx: 0, dist: d };
    } else if (obj.type === 'profile') {
      const edges = getProfileWorldEdges(obj as ProfileObject);
      for (let i = 0; i < edges.length; i++) {
        const d = ptSegDist(point, edges[i][0], edges[i][1]);
        if (!best || d < best.dist) best = { objectId: obj.id, edgeIdx: i, dist: d };
      }
    }
  }
  return best;
}

function getEdgesFromIds(objects: ObjectType[], ids: string[]): [[number, number], [number, number]][] {
  const edges: [[number, number], [number, number]][] = [];
  for (const id of ids) {
    const obj = objects.find((o) => o.id === id);
    if (!obj) continue;
    if (obj.type === 'wall') edges.push([(obj as WallObject).start, (obj as WallObject).end]);
    else if (obj.type === 'profile') edges.push(...getProfileWorldEdges(obj as ProfileObject));
  }
  return edges;
}

function getAllOtherEdges(objects: ObjectType[], excludeId: string): [[number, number], [number, number]][] {
  const edges: [[number, number], [number, number]][] = [];
  for (const obj of objects) {
    if (obj.id === excludeId) continue;
    if (obj.type === 'wall') edges.push([(obj as WallObject).start, (obj as WallObject).end]);
    else if (obj.type === 'profile') edges.push(...getProfileWorldEdges(obj as ProfileObject));
  }
  return edges;
}

function getProfileWorldEdges(p: ProfileObject): [[number, number], [number, number]][] {
  const edges: [[number, number], [number, number]][] = [];
  if (p.shape === 'circle' && p.radius) {
    const segs = p.segments || 32;
    for (let i = 0; i < segs; i++) {
      const a1 = (i / segs) * Math.PI * 2;
      const a2 = ((i + 1) / segs) * Math.PI * 2;
      edges.push([
        [p.position[0] + Math.cos(a1) * p.radius, p.position[2] + Math.sin(a1) * p.radius],
        [p.position[0] + Math.cos(a2) * p.radius, p.position[2] + Math.sin(a2) * p.radius],
      ]);
    }
  } else if (p.points && p.points.length >= 2) {
    const worldPts: [number, number][] = p.points.map((pt) => [pt[0] + p.position[0], pt[1] + p.position[2]]);
    const count = p.closed ? worldPts.length : worldPts.length - 1;
    for (let i = 0; i < count; i++) {
      edges.push([worldPts[i], worldPts[(i + 1) % worldPts.length]]);
    }
  }
  return edges;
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
  return dist(p, proj);
}

function dist(a: [number, number], b: [number, number]): number {
  return Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
}

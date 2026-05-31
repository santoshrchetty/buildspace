'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import type { WallObject, ProfileObject, ObjectType } from '@/types';

const PICK_THRESHOLD = 0.5;

type Phase = 'select-boundaries' | 'trim';

export function TrimTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const updateObject = useEditorStore((s) => s.updateObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const raycaster = useRef(new THREE.Raycaster());
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));

  const [phase, setPhase] = useState<Phase>('select-boundaries');
  const [boundaryIds, setBoundaryIds] = useState<string[]>([]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setBoundaryIds([]); setPhase('select-boundaries'); }
      if (e.key === 'Enter' && boundaryIds.length > 0) setPhase('trim');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [boundaryIds]);

  function getHitPoint(e: PointerEvent): [number, number] | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const groundHit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, groundHit)) return null;
    return [groundHit.x, groundHit.z];
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const hitPoint = getHitPoint(e.nativeEvent);
    if (!hitPoint) return;

    if (phase === 'select-boundaries') {
      // Pick a boundary edge
      const nearest = findNearestEdge(hitPoint, objects);
      if (!nearest || nearest.dist > PICK_THRESHOLD) return;

      // If shift is held, add to boundaries list
      if (e.nativeEvent.shiftKey) {
        if (!boundaryIds.includes(nearest.objectId)) {
          setBoundaryIds([...boundaryIds, nearest.objectId]);
        }
        return;
      }

      // No shift = quick trim: use all OTHER edges as boundaries
      const obj = objects.find((o) => o.id === nearest.objectId);
      if (!obj) return;

      const allOtherEdges = getAllOtherEdges(objects, nearest.objectId);

      if (obj.type === 'wall') {
        trimWall(obj as WallObject, hitPoint, allOtherEdges);
      } else if (obj.type === 'profile') {
        trimProfile(obj as ProfileObject, hitPoint, nearest.edgeIdx, allOtherEdges);
      }
    } else {
      // Precise trim mode: trim against selected boundaries only
      const nearest = findNearestEdge(hitPoint, objects, boundaryIds);
      if (!nearest || nearest.dist > PICK_THRESHOLD) return;

      const obj = objects.find((o) => o.id === nearest.objectId);
      if (!obj) return;

      const boundaryEdges = getBoundaryEdges(objects, boundaryIds);

      if (obj.type === 'wall') {
        trimWall(obj as WallObject, hitPoint, boundaryEdges);
      } else if (obj.type === 'profile') {
        trimProfile(obj as ProfileObject, hitPoint, nearest.edgeIdx, boundaryEdges);
      }
    }
  }

  function trimWall(wall: WallObject, hitPoint: [number, number], boundaries: [[number, number], [number, number]][]) {
    const intersections: { t: number }[] = [];
    for (const edge of boundaries) {
      const ix = segSegIntersection(wall.start, wall.end, edge[0], edge[1]);
      if (ix) intersections.push({ t: ix.t });
    }
    if (intersections.length === 0) return;

    const hitT = projectOnSeg(hitPoint, wall.start, wall.end);
    let left = 0, right = 1;
    for (const ix of intersections) {
      if (ix.t < hitT && ix.t > left) left = ix.t;
      if (ix.t > hitT && ix.t < right) right = ix.t;
    }

    const newStart = lerp2(wall.start, wall.end, left);
    const newEnd = lerp2(wall.start, wall.end, right);

    if (dist2(newStart, newEnd) < 0.01) { deleteObject(wall.id); return; }
    updateObject(wall.id, { start: newStart, end: newEnd });
  }

  function trimProfile(profile: ProfileObject, hitPoint: [number, number], edgeIdx: number, boundaries: [[number, number], [number, number]][]) {
    let localPts: [number, number][];
    let isClosed: boolean;

    if (profile.shape === 'circle' && profile.radius) {
      const segs = profile.segments || 32;
      localPts = [];
      for (let i = 0; i < segs; i++) {
        const angle = (i / segs) * Math.PI * 2;
        localPts.push([Math.cos(angle) * profile.radius, Math.sin(angle) * profile.radius]);
      }
      isClosed = true;
    } else if (profile.points && profile.points.length >= 2) {
      localPts = profile.points.map((p) => [p[0], p[1]] as [number, number]);
      isClosed = !!profile.closed;
    } else {
      return;
    }

    const worldPts: [number, number][] = localPts.map((p) => [
      p[0] + profile.position[0], p[1] + profile.position[2],
    ]);

    // Simple case: 2-point open line
    if (!isClosed && worldPts.length === 2) {
      const lineStart = worldPts[0];
      const lineEnd = worldPts[1];

      // Find all intersections with boundaries
      const intersections: number[] = [];
      for (const boundary of boundaries) {
        const ix = segSegIntersection(lineStart, lineEnd, boundary[0], boundary[1]);
        if (ix) intersections.push(ix.t);
      }
      if (intersections.length === 0) return;

      // Where did user click on the line?
      const hitT = projectOnSeg(hitPoint, lineStart, lineEnd);

      // Find nearest intersection on each side of the click
      let left = 0, right = 1;
      for (const t of intersections) {
        if (t < hitT && t > left) left = t;
        if (t > hitT && t < right) right = t;
      }

      // The clicked segment is between left and right — remove it
      // Keep the longer remaining part, or split into two lines
      const keepLeft = left > 0.01; // there's a segment from 0 to left
      const keepRight = right < 0.99; // there's a segment from right to 1

      if (keepLeft && keepRight) {
        // Split: shorten current line to [0, left], create new line [right, 1]
        const newEnd: [number, number] = lerp2(lineStart, lineEnd, left);
        const cx1 = (lineStart[0] + newEnd[0]) / 2;
        const cz1 = (lineStart[1] + newEnd[1]) / 2;
        updateObject(profile.id, {
          position: [cx1, profile.position[1], cz1],
          points: [[lineStart[0] - cx1, lineStart[1] - cz1], [newEnd[0] - cx1, newEnd[1] - cz1]],
        });

        // Create second segment
        const newStart2: [number, number] = lerp2(lineStart, lineEnd, right);
        const cx2 = (newStart2[0] + lineEnd[0]) / 2;
        const cz2 = (newStart2[1] + lineEnd[1]) / 2;
        const { addObject } = useEditorStore.getState();
        addObject({
          ...profile,
          id: crypto.randomUUID(),
          name: profile.name + ' (trim)',
          position: [cx2, profile.position[1], cz2],
          points: [[newStart2[0] - cx2, newStart2[1] - cz2], [lineEnd[0] - cx2, lineEnd[1] - cz2]],
        });
      } else if (keepLeft) {
        // Keep only [0, left]
        const newEnd: [number, number] = lerp2(lineStart, lineEnd, left);
        const cx = (lineStart[0] + newEnd[0]) / 2;
        const cz = (lineStart[1] + newEnd[1]) / 2;
        updateObject(profile.id, {
          position: [cx, profile.position[1], cz],
          points: [[lineStart[0] - cx, lineStart[1] - cz], [newEnd[0] - cx, newEnd[1] - cz]],
        });
      } else if (keepRight) {
        // Keep only [right, 1]
        const newStart: [number, number] = lerp2(lineStart, lineEnd, right);
        const cx = (newStart[0] + lineEnd[0]) / 2;
        const cz = (newStart[1] + lineEnd[1]) / 2;
        updateObject(profile.id, {
          position: [cx, profile.position[1], cz],
          points: [[newStart[0] - cx, newStart[1] - cz], [lineEnd[0] - cx, lineEnd[1] - cz]],
        });
      } else {
        // Entire line is between boundaries — delete it
        deleteObject(profile.id);
      }
      return;
    }

    // Multi-point / closed shape case
    const ptCount = worldPts.length;
    const edgeCount = isClosed ? ptCount : ptCount - 1;
    if (edgeIdx >= edgeCount) return;

    const nextIdx = (edgeIdx + 1) % ptCount;
    const edgeStart = worldPts[edgeIdx];
    const edgeEnd = worldPts[nextIdx];

    const intersections: { t: number }[] = [];
    for (const boundary of boundaries) {
      const ix = segSegIntersection(edgeStart, edgeEnd, boundary[0], boundary[1]);
      if (ix) intersections.push({ t: ix.t });
    }
    if (intersections.length === 0) return;

    const hitT = projectOnSeg(hitPoint, edgeStart, edgeEnd);
    let left = 0, right = 1;
    for (const ix of intersections) {
      if (ix.t < hitT && ix.t > left) left = ix.t;
      if (ix.t > hitT && ix.t < right) right = ix.t;
    }

    const trimStart: [number, number] = [
      localPts[edgeIdx][0] + (localPts[nextIdx][0] - localPts[edgeIdx][0]) * left,
      localPts[edgeIdx][1] + (localPts[nextIdx][1] - localPts[edgeIdx][1]) * left,
    ];
    const trimEnd: [number, number] = [
      localPts[edgeIdx][0] + (localPts[nextIdx][0] - localPts[edgeIdx][0]) * right,
      localPts[edgeIdx][1] + (localPts[nextIdx][1] - localPts[edgeIdx][1]) * right,
    ];

    const newPts: [number, number][] = [];
    newPts.push(trimEnd);
    let idx = nextIdx;
    for (let i = 0; i < ptCount; i++) {
      if (idx === edgeIdx) break;
      newPts.push(localPts[idx]);
      idx = (idx + 1) % ptCount;
    }
    newPts.push(localPts[edgeIdx]);
    newPts.push(trimStart);

    updateObject(profile.id, {
      shape: 'polygon',
      points: newPts,
      closed: false,
      radius: undefined,
      segments: undefined,
    } as any);
  }

  // Boundary highlight lines
  const boundaryLines: { a: [number, number]; b: [number, number] }[] = [];
  for (const id of boundaryIds) {
    const obj = objects.find((o) => o.id === id);
    if (!obj) continue;
    if (obj.type === 'wall') {
      const w = obj as WallObject;
      boundaryLines.push({ a: w.start, b: w.end });
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      const edges = getProfileWorldEdges(p);
      for (const e of edges) boundaryLines.push({ a: e[0], b: e[1] });
    }
  }

  const instruction = phase === 'select-boundaries'
    ? boundaryIds.length === 0
      ? 'Click a segment to trim (auto). Shift+click to select boundaries.'
      : `${boundaryIds.length} boundary(s). Enter to trim mode. Esc to reset.`
    : 'Click the segment to trim. Esc to reset.';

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

      {/* Highlight boundary edges */}
      {boundaryLines.map((line, i) => (
        <Line
          key={i}
          points={[[line.a[0], 0.04, line.a[1]], [line.b[0], 0.04, line.b[1]]]}
          color="#ef4444"
          lineWidth={3}
        />
      ))}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {instruction} Esc to reset.
        </div>
      </Html>
    </>
  );
}

// --- Helpers ---

function getBoundaryEdges(objects: ObjectType[], boundaryIds: string[]): [[number, number], [number, number]][] {
  const edges: [[number, number], [number, number]][] = [];
  for (const id of boundaryIds) {
    const obj = objects.find((o) => o.id === id);
    if (!obj) continue;
    if (obj.type === 'wall') {
      edges.push([(obj as WallObject).start, (obj as WallObject).end]);
    } else if (obj.type === 'profile') {
      edges.push(...getProfileWorldEdges(obj as ProfileObject));
    }
  }
  return edges;
}

function getAllOtherEdges(objects: ObjectType[], excludeId: string): [[number, number], [number, number]][] {
  const edges: [[number, number], [number, number]][] = [];
  for (const obj of objects) {
    if (obj.id === excludeId) continue;
    if (obj.type === 'wall') {
      edges.push([(obj as WallObject).start, (obj as WallObject).end]);
    } else if (obj.type === 'profile') {
      edges.push(...getProfileWorldEdges(obj as ProfileObject));
    }
  }
  return edges;
}

interface NearestEdge {
  objectId: string;
  edgeIdx: number;
  dist: number;
}

function findNearestEdge(point: [number, number], objects: ObjectType[], excludeIds?: string[]): NearestEdge | null {
  let best: NearestEdge | null = null;

  for (const obj of objects) {
    if (excludeIds && excludeIds.includes(obj.id)) continue;
    if (obj.type === 'wall') {
      const wall = obj as WallObject;
      const d = ptSegDist(point, wall.start, wall.end);
      if (!best || d < best.dist) best = { objectId: obj.id, edgeIdx: 0, dist: d };
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      const edges = getProfileWorldEdges(p);
      for (let i = 0; i < edges.length; i++) {
        const d = ptSegDist(point, edges[i][0], edges[i][1]);
        if (!best || d < best.dist) best = { objectId: obj.id, edgeIdx: i, dist: d };
      }
    }
  }

  return best;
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
  return dist2(p, proj);
}

function lerp2(a: [number, number], b: [number, number], t: number): [number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function dist2(a: [number, number], b: [number, number]): number {
  return Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
}

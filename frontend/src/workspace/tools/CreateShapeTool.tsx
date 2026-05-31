'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import type { ObjectType, WallObject, ProfileObject } from '@/types';

type Pt = [number, number];

interface EdgeRef {
  objectId: string;
  edgeIdx: number;
  a: Pt;
  b: Pt;
}

const PICK_THRESHOLD = 0.5;

export function CreateShapeTool() {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const planeRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const raycaster = useRef(new THREE.Raycaster());

  const [pickedEdges, setPickedEdges] = useState<EdgeRef[]>([]);
  const [hoverEdge, setHoverEdge] = useState<EdgeRef | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { setPickedEdges([]); setHoverEdge(null); }
      if (e.key === 'Enter' && pickedEdges.length >= 2) finishShape();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickedEdges]);

  function getGroundPoint(nativeEvent: PointerEvent): Pt | null {
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.current.ray.intersectPlane(planeRef.current, hit)) return null;
    return [hit.x, hit.z];
  }

  function findNearestEdge(clickPt: Pt): EdgeRef | null {
    const allEdges = getAllSceneEdges(objects);
    let best: EdgeRef | null = null;
    let bestDist = PICK_THRESHOLD;

    for (const edge of allEdges) {
      const d = ptSegDist(clickPt, edge.a, edge.b);
      if (d < bestDist) {
        bestDist = d;
        best = edge;
      }
    }
    return best;
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) return;

    const edge = findNearestEdge(pt);
    if (!edge) return;

    if (pickedEdges.length === 0) {
      // First edge: orient based on click position (user clicks on the "outside",
      // so the edge should go CW — meaning the click point should be to the RIGHT of a→b)
      const oriented = orientFirstEdge(edge, pt);
      setPickedEdges([oriented]);
    } else {
      // Subsequent edges: orient so edge.a connects to previous edge.b (nearest endpoint)
      const prevEnd = pickedEdges[pickedEdges.length - 1].b;
      const oriented = orientToConnect(edge, prevEnd);
      setPickedEdges([...pickedEdges, oriented]);
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const pt = getGroundPoint(e.nativeEvent);
    if (!pt) { setHoverEdge(null); return; }
    setHoverEdge(findNearestEdge(pt));
  }

  function finishShape() {
    if (pickedEdges.length < 2) return;

    // Build polygon vertices from edge chain
    const polygon = buildPolygonFromChain(pickedEdges);
    if (polygon.length < 3) { setPickedEdges([]); return; }

    // Ensure clockwise winding
    const cwPolygon = ensureClockwise(polygon);

    const cx = cwPolygon.reduce((s, p) => s + p[0], 0) / cwPolygon.length;
    const cz = cwPolygon.reduce((s, p) => s + p[1], 0) / cwPolygon.length;
    const relPoints: Pt[] = cwPolygon.map((p) => [p[0] - cx, p[1] - cz]);

    const obj: ProfileObject = {
      id: uuid(),
      type: 'profile',
      shape: 'polygon',
      name: 'Shape',
      position: [cx, 0, cz],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      points: relPoints,
      closed: true,
      extrudeHeight: 0,
      visible: true,
      locked: false,
    };
    addObject(obj);
    setPickedEdges([]);
    setHoverEdge(null);
  }

  // Preview
  const chainPoints = buildPreviewChain(pickedEdges);
  const joinLines = buildJoinLines(pickedEdges);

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

      {/* Hover highlight */}
      {hoverEdge && (
        <Line
          points={[[hoverEdge.a[0], 0.04, hoverEdge.a[1]], [hoverEdge.b[0], 0.04, hoverEdge.b[1]]]}
          color="#f59e0b"
          lineWidth={3}
        />
      )}

      {/* Picked edges (solid green) */}
      {pickedEdges.map((edge, i) => (
        <Line
          key={i}
          points={[[edge.a[0], 0.03, edge.a[1]], [edge.b[0], 0.03, edge.b[1]]]}
          color="#22c55e"
          lineWidth={2.5}
        />
      ))}

      {/* Join lines between edges (dashed yellow) */}
      {joinLines.map((seg, i) => (
        <Line
          key={`join-${i}`}
          points={seg}
          color="#f59e0b"
          lineWidth={1.5}
          dashed
          dashSize={0.15}
          gapSize={0.1}
        />
      ))}

      {/* Direction arrows on edges */}
      {pickedEdges.map((edge, i) => {
        const mx = (edge.a[0] + edge.b[0]) / 2;
        const mz = (edge.a[1] + edge.b[1]) / 2;
        return (
          <mesh key={`arrow-${i}`} position={[mx, 0.05, mz]}>
            <sphereGeometry args={[0.05, 6, 6]} />
            <meshBasicMaterial color="#16a34a" depthTest={false} />
          </mesh>
        );
      })}

      {/* Start marker (green) */}
      {pickedEdges.length > 0 && (
        <mesh position={[pickedEdges[0].a[0], 0.05, pickedEdges[0].a[1]]}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshBasicMaterial color="#22c55e" depthTest={false} />
        </mesh>
      )}

      {/* End marker (red) */}
      {pickedEdges.length > 0 && (
        <mesh position={[pickedEdges[pickedEdges.length - 1].b[0], 0.05, pickedEdges[pickedEdges.length - 1].b[1]]}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshBasicMaterial color="#ef4444" depthTest={false} />
        </mesh>
      )}

      {/* Closing line preview (dashed red) */}
      {pickedEdges.length >= 2 && (() => {
        const lastEnd = pickedEdges[pickedEdges.length - 1].b;
        const firstStart = pickedEdges[0].a;
        if (dist(lastEnd, firstStart) > 0.01) {
          return (
            <Line
              points={[[lastEnd[0], 0.03, lastEnd[1]], [firstStart[0], 0.03, firstStart[1]]]}
              color="#ef4444"
              lineWidth={1.5}
              dashed
              dashSize={0.15}
              gapSize={0.1}
            />
          );
        }
        return null;
      })()}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {pickedEdges.length === 0
            ? 'Click edges clockwise to form a shape. Esc to cancel.'
            : `${pickedEdges.length} edge(s). Enter to close. Esc to cancel.`}
        </div>
      </Html>
    </>
  );
}

// --- Orientation logic ---

/**
 * Orient first edge: the click point should be to the RIGHT of a→b (clockwise convention).
 * Cross product (b-a) × (click-a): if positive, click is on left → flip edge.
 */
function orientFirstEdge(edge: EdgeRef, clickPt: Pt): EdgeRef {
  const cross = (edge.b[0] - edge.a[0]) * (clickPt[1] - edge.a[1])
              - (edge.b[1] - edge.a[1]) * (clickPt[0] - edge.a[0]);
  // cross > 0 means clickPt is to the LEFT of a→b, so flip to make it CW
  if (cross > 0) return { ...edge, a: edge.b, b: edge.a };
  return edge;
}

/**
 * Orient edge so its nearest endpoint to prevEnd becomes .a
 */
function orientToConnect(edge: EdgeRef, prevEnd: Pt): EdgeRef {
  const dA = dist(edge.a, prevEnd);
  const dB = dist(edge.b, prevEnd);
  if (dB < dA) return { ...edge, a: edge.b, b: edge.a };
  return edge;
}

// --- Polygon building ---

/**
 * Build polygon from chain.
 * Each edge contributes its .a point. The last edge also contributes .b.
 * Where there's a gap between consecutive edges, use the midpoint as the join vertex.
 */
function buildPolygonFromChain(edges: EdgeRef[]): Pt[] {
  if (edges.length === 0) return [];

  const polygon: Pt[] = [];

  for (let i = 0; i < edges.length; i++) {
    // Add edge start
    polygon.push(edges[i].a);

    // If there's a next edge and a gap, add a join point
    if (i < edges.length - 1) {
      const gap = dist(edges[i].b, edges[i + 1].a);
      if (gap > 0.01) {
        // Add edge end as a vertex (it's a real corner, not a duplicate)
        polygon.push(edges[i].b);
      }
      // If no gap, edge.b ≈ next edge.a, so skip to avoid duplicate
    } else {
      // Last edge: add .b only if it doesn't coincide with first point
      const gap = dist(edges[i].b, edges[0].a);
      if (gap > 0.01) {
        polygon.push(edges[i].b);
      }
    }
  }

  return polygon;
}

/**
 * Ensure polygon is clockwise (negative signed area in screen coords where Z+ is down).
 * In our XZ plane: CW means positive signed area with standard formula.
 */
function ensureClockwise(polygon: Pt[]): Pt[] {
  const area = signedArea(polygon);
  // In XZ plane with Z going "into screen" in top view, CW = negative signed area
  if (area > 0) return polygon.slice().reverse();
  return polygon;
}

function signedArea(polygon: Pt[]): number {
  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const j = (i + 1) % polygon.length;
    area += polygon[i][0] * polygon[j][1];
    area -= polygon[j][0] * polygon[i][1];
  }
  return area / 2;
}

// --- Preview helpers ---

function buildPreviewChain(edges: EdgeRef[]): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (const edge of edges) {
    pts.push([edge.a[0], 0.03, edge.a[1]]);
    pts.push([edge.b[0], 0.03, edge.b[1]]);
  }
  return pts;
}

function buildJoinLines(edges: EdgeRef[]): [number, number, number][][] {
  const joins: [number, number, number][][] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const gap = dist(edges[i].b, edges[i + 1].a);
    if (gap > 0.01) {
      joins.push([
        [edges[i].b[0], 0.03, edges[i].b[1]],
        [edges[i + 1].a[0], 0.03, edges[i + 1].a[1]],
      ]);
    }
  }
  return joins;
}

// --- Scene edge collection ---

function getAllSceneEdges(objects: ObjectType[]): EdgeRef[] {
  const edges: EdgeRef[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;

    if (obj.type === 'wall') {
      const w = obj as WallObject;
      edges.push({ objectId: obj.id, edgeIdx: 0, a: w.start, b: w.end });
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      if (p.shape === 'circle' && p.radius) {
        const segs = p.segments || 32;
        for (let i = 0; i < segs; i++) {
          const a1 = (i / segs) * Math.PI * 2;
          const a2 = ((i + 1) / segs) * Math.PI * 2;
          edges.push({
            objectId: obj.id,
            edgeIdx: i,
            a: [p.position[0] + Math.cos(a1) * p.radius, p.position[2] + Math.sin(a1) * p.radius],
            b: [p.position[0] + Math.cos(a2) * p.radius, p.position[2] + Math.sin(a2) * p.radius],
          });
        }
      } else if (p.points && p.points.length >= 2) {
        const count = p.closed ? p.points.length : p.points.length - 1;
        for (let i = 0; i < count; i++) {
          const j = (i + 1) % p.points.length;
          edges.push({
            objectId: obj.id,
            edgeIdx: i,
            a: [p.points[i][0] + p.position[0], p.points[i][1] + p.position[2]],
            b: [p.points[j][0] + p.position[0], p.points[j][1] + p.position[2]],
          });
        }
      }
    }
  }

  return edges;
}

// --- Geometry ---

function ptSegDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-10) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
}

function dist(a: Pt, b: Pt): number {
  return Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
}

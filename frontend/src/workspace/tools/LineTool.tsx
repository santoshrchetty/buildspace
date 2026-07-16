'use client';

import { useRef, useState, useEffect } from 'react';
import { Line, Html } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { tryAutoFace } from '@/engine/faceFinder';
import { planeFromType } from '@/engine/sketchPlane';
import { computeInferenceLines } from '@/engine/inferenceLines';
import type { InferenceLine } from '@/engine/inferenceLines';
import { InferenceLines } from '@/workspace/InferenceLines';
import { usePlaneStore } from '@/store/planeStore';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import { useSnap } from '@/hooks/useSnap';
import { SnapMarker } from '@/workspace/SnapMarker';
import { SnapType, type SnapResult } from '@/engine/snapping';
import type { ProfileObject } from '@/types';
import { planeUVToWorld, worldToPlaneUV } from '@/utils/plane';

const CLOSE_THRESHOLD = 0.3;
type AxisLock = 'x' | 'z' | null;

const AXIS_COLOR: Record<string, string> = { x: '#e53935', z: '#43a047', null: '#4f9eff' };

function inferAxis(dx: number, dz: number, locked: AxisLock): AxisLock {
  if (locked) return locked;
  if (Math.abs(dx) < 0.001 && Math.abs(dz) < 0.001) return null;
  return Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z';
}

export function LineTool() {
  const addObject = useEditorStore((s) => s.addObject);
  const objects = useEditorStore((s) => s.scene.objects);
  const getSnap = useSnap();

  // ── Committed points stored as WORLD 3D — never re-projected ──────────────
  const [points3d, setPoints3d] = useState<[number, number, number][]>([]);
  // UV of each committed point re-derived in the CURRENT plane's space (for axis constraint)
  // Recomputed from points3d whenever planeType changes
  const [pointsUV, setPointsUV] = useState<[number, number][]>([]);

  const [preview3d, setPreview3d] = useState<[number, number, number] | null>(null);
  const [previewUV, setPreviewUV] = useState<[number, number] | null>(null);
  const [showPrompt, setShowPrompt] = useState(true);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);
  const [inferLines, setInferLines] = useState<InferenceLine[]>([]);
  const [axisLock, setAxisLock] = useState<AxisLock>(null);
  const [inferredAxis, setInferredAxis] = useState<AxisLock>(null);
  const [typeBuffer, setTypeBuffer] = useState('');

  const { planeType, offset } = usePlaneStore();

  const lastClickTime = useRef(0);
  const lastClickPt = useRef<[number, number] | null>(null);
  const points3dRef = useRef<[number, number, number][]>([]);
  const pointsUVRef = useRef<[number, number][]>([]);
  const previewUVRef = useRef<[number, number] | null>(null);
  const preview3dRef = useRef<[number, number, number] | null>(null);
  // Capture the plane state at the time of each click — for axis constraint
  const clickPlaneRef = useRef<{ planeType: string; offset: number }>({ planeType, offset });

  useEffect(() => { points3dRef.current = points3d; }, [points3d]);
  useEffect(() => { pointsUVRef.current = pointsUV; }, [pointsUV]);
  useEffect(() => { previewUVRef.current = previewUV; }, [previewUV]);
  useEffect(() => { preview3dRef.current = preview3d; }, [preview3d]);

  // When plane type changes mid-draw, re-derive all UVs from frozen world 3D
  // so axis constraint math stays valid in the new plane's coordinate space
  useEffect(() => {
    if (points3dRef.current.length === 0) return;
    const remapped = points3dRef.current.map(p => worldToPlaneUV(p, planeType));
    setPointsUV(remapped);
    pointsUVRef.current = remapped;
  }, [planeType]);

  let planeRotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  let planePosition: [number, number, number] = [0, offset, 0];
  if (planeType === 'xz') { planeRotation = [0, 0, 0]; planePosition = [0, 0, offset]; }
  else if (planeType === 'yz') { planeRotation = [0, Math.PI / 2, 0]; planePosition = [offset, 0, 0]; }

  function reset() {
    setPoints3d([]); points3dRef.current = [];
    setPointsUV([]); pointsUVRef.current = [];
    setPreview3d(null); preview3dRef.current = null;
    setPreviewUV(null); previewUVRef.current = null;
    setShowPrompt(true);
    setAxisLock(null);
    setInferredAxis(null);
    setTypeBuffer('');
    lastClickPt.current = null;
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight') { e.preventDefault(); setAxisLock('x'); return; }
      if (e.key === 'ArrowLeft')  { e.preventDefault(); setAxisLock('z'); return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setAxisLock(null); return; }
      if (e.key === 'Escape') { reset(); return; }

      if (e.key === 'Enter') {
        const pts = points3dRef.current;
        const uvs = pointsUVRef.current;
        if (typeBuffer && pts.length > 0 && previewUVRef.current) {
          const len = parseFloat(typeBuffer);
          if (!isNaN(len) && len > 0) {
            const lastUV = uvs[uvs.length - 1];
            const p = previewUVRef.current;
            const dx = p[0] - lastUV[0], dz = p[1] - lastUV[1];
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d > 0.001) {
              const endUV: [number, number] = [lastUV[0] + (dx / d) * len, lastUV[1] + (dz / d) * len];
              const end3d = planeUVToWorld(endUV, planeType, offset);
              const next3d = [...pts, end3d] as [number, number, number][];
              const nextUV = [...uvs, endUV] as [number, number][];
              setPoints3d(next3d); points3dRef.current = next3d;
              setPointsUV(nextUV); pointsUVRef.current = nextUV;
              setTypeBuffer('');
              return;
            }
          }
        }
        if (pts.length >= 2) finishProfile(pts, pointsUVRef.current, false);
        return;
      }

      if ((e.key >= '0' && e.key <= '9') || e.key === '.') {
        if (points3dRef.current.length === 0) return;
        setTypeBuffer(prev => prev + e.key); return;
      }
      if (e.key === 'Backspace') { setTypeBuffer(prev => prev.slice(0, -1)); return; }
    }
    function onTouchAction(e: Event) {
      const action = (e as CustomEvent).detail;
      if (action === 'finish' && points3dRef.current.length >= 2)
        finishProfile(points3dRef.current, pointsUVRef.current, false);
      if (action === 'cancel') reset();
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('touch-action', onTouchAction);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touch-action', onTouchAction);
    };
  }, [typeBuffer, planeType, offset]);

  function applyAxisConstraint(
    uv: [number, number],
    fromUV: [number, number],
    lock: AxisLock,
  ): [number, number] {
    const axis = lock ?? inferAxis(uv[0] - fromUV[0], uv[1] - fromUV[1], lock);
    if (axis === 'x') return [uv[0], fromUV[1]];
    if (axis === 'z') return [fromUV[0], uv[1]];
    return uv;
  }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);
    setTypeBuffer('');

    const snap = getSnap(e.nativeEvent);
    if (!snap) return;

    let uv = snap.uv;
    const uvs = pointsUVRef.current;
    if (uvs.length > 0) uv = applyAxisConstraint(uv, uvs[uvs.length - 1], axisLock);

    // Preserve snapped world coordinate; only rebuild if axis-constrained
    const world3d: [number, number, number] = (axisLock && uvs.length > 0)
      ? planeUVToWorld(uv, planeType, offset)
      : snap.world;

    const now = Date.now();
    if (lastClickPt.current && uvs.length >= 2 && now - lastClickTime.current < 400) {
      const dx = uv[0] - lastClickPt.current[0], dz = uv[1] - lastClickPt.current[1];
      if (Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD) {
        finishProfile(points3dRef.current, uvs, false);
        lastClickTime.current = 0; return;
      }
    }
    lastClickTime.current = now;
    lastClickPt.current = uv;

    if (uvs.length >= 3) {
      const dx = uv[0] - uvs[0][0], dz = uv[1] - uvs[0][1];
      if (Math.sqrt(dx * dx + dz * dz) < CLOSE_THRESHOLD) {
        finishProfile(points3dRef.current, uvs, true); return;
      }
    }

    const next3d = [...points3dRef.current, world3d] as [number, number, number][];
    const nextUV = [...uvs, uv] as [number, number][];
    setPoints3d(next3d); points3dRef.current = next3d;
    setPointsUV(nextUV); pointsUVRef.current = nextUV;
    clickPlaneRef.current = { planeType, offset };
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const snap = getSnap(e.nativeEvent);
    if (!snap) { setPreview3d(null); setPreviewUV(null); setSnapResult(null); return; }

    setSnapResult(snap);
    let uv = snap.uv;
    const uvs = pointsUVRef.current;

    if (uvs.length > 0) {
      uv = applyAxisConstraint(uv, uvs[uvs.length - 1], axisLock);
      const dx = uv[0] - uvs[uvs.length - 1][0], dz = uv[1] - uvs[uvs.length - 1][1];
      setInferredAxis(inferAxis(dx, dz, axisLock));
    }

    const fromUV = uvs.length > 0 ? uvs[uvs.length - 1] : null;
    if (fromUV && (snap.type === SnapType.Grid || snap.type === SnapType.None)) {
      setInferLines(computeInferenceLines(uv, objects, fromUV));
    } else {
      setInferLines([]);
    }

    // Preview 3D point: use snap.world directly (preserves cross-plane coords)
    // Only rebuild from UV if axis-constrained
    const prev3d: [number, number, number] = (axisLock && pointsUVRef.current.length > 0)
      ? planeUVToWorld(uv, planeType, offset)
      : snap.world;
    setPreview3d(prev3d); preview3dRef.current = prev3d;
    setPreviewUV(uv); previewUVRef.current = uv;
  }

  function finishProfile(
    pts3d: [number, number, number][],
    uvs: [number, number][],
    closed: boolean,
  ) {
    if (pts3d.length < 2) return;

    const sketchPlane = planeFromType(planeType, offset);
    const autoFaces = closed || uvs.length >= 3 ? tryAutoFace(objects, pts3d, closed, sketchPlane) : [];

    const cx = uvs.reduce((s, p) => s + p[0], 0) / uvs.length;
    const cz = uvs.reduce((s, p) => s + p[1], 0) / uvs.length;
    const center3D = planeUVToWorld([cx, cz], planeType, offset);

    let rotation: [number, number, number] = [0, 0, 0];
    if (planeType === 'xz') rotation = [Math.PI / 2, 0, 0];
    else if (planeType === 'yz') rotation = [Math.PI / 2, Math.PI / 2, 0];

    if (!closed) {
      const TOPO_TOL = 0.01;
      const dist3 = (a: [number,number,number], b: [number,number,number]) =>
        Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2);
      const currentObjects = useEditorStore.getState().scene.objects;
      for (const obj of currentObjects) {
        if (obj.type !== 'profile') continue;
        const p = obj as ProfileObject;
        if (p.closed || p.extrudeHeight !== 0 || !p.points3d || p.points3d.length < 2) continue;
        const existFirst = p.points3d[0];
        const existLast = p.points3d[p.points3d.length - 1];
        const newFirst = pts3d[0];
        const newLast = pts3d[pts3d.length - 1];

        // new chain's start connects to existing end
        if (dist3(newFirst, existLast) < TOPO_TOL) {
          const merged = [...p.points3d, ...pts3d.slice(1)] as [number,number,number][];
          useEditorStore.getState().updateObject(obj.id, { points3d: merged });
          reset(); return;
        }
        // new chain's end connects to existing start
        if (dist3(newLast, existFirst) < TOPO_TOL) {
          const merged = [...pts3d.slice(0, -1), ...p.points3d] as [number,number,number][];
          useEditorStore.getState().updateObject(obj.id, { points3d: merged });
          reset(); return;
        }
        // new chain's start connects to existing start (reverse existing then prepend new)
        if (dist3(newFirst, existFirst) < TOPO_TOL) {
          const merged = [...([...p.points3d].reverse()), ...pts3d.slice(1)] as [number,number,number][];
          useEditorStore.getState().updateObject(obj.id, { points3d: merged });
          reset(); return;
        }
        // new chain's end connects to existing end (append reversed new)
        if (dist3(newLast, existLast) < TOPO_TOL) {
          const merged = [...p.points3d, ...([...pts3d].reverse()).slice(1)] as [number,number,number][];
          useEditorStore.getState().updateObject(obj.id, { points3d: merged });
          reset(); return;
        }
      }
    }

    addObject({
      id: uuid(), type: 'profile', shape: 'polygon',
      name: closed ? 'Polygon' : 'Polyline',
      position: center3D, rotation, scale: [1, 1, 1],
      points3d: closed ? undefined : pts3d,
      points: uvs.map(p => [p[0] - cx, p[1] - cz]),
      closed, extrudeHeight: 0, visible: true, locked: false,
    } as ProfileObject);

    for (const face of autoFaces) {
      const fcx = face.uv.reduce((s, p) => s + p[0], 0) / face.uv.length;
      const fcz = face.uv.reduce((s, p) => s + p[1], 0) / face.uv.length;
      const fc3D = planeUVToWorld([fcx, fcz], planeType, offset);
      addObject({
        id: uuid(), type: 'profile', shape: 'polygon', name: 'Face',
        position: fc3D, rotation, scale: [1, 1, 1],
        points: face.uv.map(p => [p[0] - fcx, p[1] - fcz]),
        verticesWorld: face.world,
        plane: sketchPlane,
        closed: true, extrudeHeight: 0, visible: true, locked: false,
      } as ProfileObject);
    }

    reset();
  }

  const activeAxis = axisLock ?? inferredAxis;
  const lineColor = AXIS_COLOR[activeAxis ?? 'null'];
  const lastUV = pointsUV.length > 0 ? pointsUV[pointsUV.length - 1] : null;
  const segLen = (lastUV && previewUV)
    ? Math.sqrt((previewUV[0] - lastUV[0]) ** 2 + (previewUV[1] - lastUV[1]) ** 2).toFixed(3)
    : null;
  const axisLabel = axisLock === 'x' ? ' [X]' : axisLock === 'z' ? ' [Z]' : '';
  const isNearClose = pointsUV.length >= 3 && previewUV &&
    Math.sqrt((previewUV[0] - pointsUV[0][0]) ** 2 + (previewUV[1] - pointsUV[0][1]) ** 2) < CLOSE_THRESHOLD;

  // Build line points from frozen world coords — first point never moves
  const linePoints3d: [number, number, number][] = [...points3d];
  if (preview3d && points3d.length > 0) linePoints3d.push(preview3d);

  return (
    <>
      {showPrompt && points3d.length === 0 && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="Polyline"
            hint="Click on the canvas to start drawing."
            mode="point"
            onConfirm={(x, z) => {
              const uv: [number, number] = [x, z];
              const w3d = planeUVToWorld(uv, planeType, offset);
              setPoints3d([w3d]); points3dRef.current = [w3d];
              setPointsUV([uv]); pointsUVRef.current = [uv];
              setShowPrompt(false);
            }}
            onDismiss={() => setShowPrompt(false)}
          />
        </Html>
      )}

      <mesh rotation={planeRotation} position={planePosition} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove}>
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      <InferenceLines lines={inferLines} />
      {snapResult && <SnapMarker result={snapResult} />}

      {/* Committed point markers — rendered at frozen world positions */}
      {points3d.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color={i === 0 ? '#22c55e' : lineColor} depthTest={false} />
        </mesh>
      ))}

      {linePoints3d.length >= 2 && (
        <Line points={linePoints3d} color={lineColor} lineWidth={2} />
      )}

      {isNearClose && points3d.length > 0 && (
        <mesh position={points3d[0]}>
          <ringGeometry args={[0.12, 0.18, 16]} />
          <meshBasicMaterial color="#22c55e" depthTest={false} />
        </mesh>
      )}

      <Html center position={[0, 0, 0]} style={{ width: '100vw', pointerEvents: 'none', position: 'absolute', bottom: 40, left: 0 }}>
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 bg-white/90 border border-[#d0d0d0] text-[#333] text-[11px] px-3 py-1 rounded shadow-sm whitespace-nowrap flex items-center gap-3">
          {points3d.length === 0 ? (
            <span>Click to set start point</span>
          ) : (
            <>
              {segLen && (
                <span className="font-mono font-semibold" style={{ color: lineColor }}>
                  {typeBuffer ? `→ ${typeBuffer}m` : `${segLen}m${axisLabel}`}
                </span>
              )}
              <span className="text-[#888]">
                {isNearClose ? '● Close polygon'
                  : typeBuffer ? 'Type length + Enter'
                  : `Click to add point · ←→ lock axis · Type length · Enter finish · Esc cancel`}
              </span>
            </>
          )}
        </div>
      </Html>
    </>
  );
}

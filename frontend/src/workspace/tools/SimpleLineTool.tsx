'use client';

/**
 * SimpleLineTool — R3F wrapper for the 2-Line drawing tool.
 *
 * Architecture:
 *   - All CAD logic lives in LineToolEngine (pure state machine, no React).
 *   - This component only does: event wiring, snap resolution, rendering preview, store dispatch.
 *   - The engine is instantiated once per mount and reset on unmount.
 */

import { useRef, useState, useEffect, useCallback } from 'react';
import { Html, Line } from '@react-three/drei';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { drawState, notifyDrawState } from '@/components/ToolOptions';
import { computeInferenceLines } from '@/engine/inferenceLines';
import type { InferenceLine } from '@/engine/inferenceLines';
import { InferenceLines } from '@/workspace/InferenceLines';
import { useWorkPlaneStore } from '@/store/workPlaneStore';
import { usePlaneStore } from '@/store/planeStore';
import { FirstPointPrompt } from '@/components/FirstPointPrompt';
import { useSnapPoint } from '@/hooks/useSnapPoint';
import { SnapMarker } from '@/workspace/SnapMarker';
import type { SnapPreview } from '@/engine/snapManager';
import type { ProfileObject } from '@/types';
import { uvToWorld, worldToUV } from '@/engine/sketchPlane';
import { worldToPlaneUV } from '@/utils/plane';
import { LineToolEngine, liftForPreview, dist3, AXIS_COLOR, AXIS_DIR } from '@/engine/tools';
import type { Vec3, ToolCommand, AxisLock } from '@/engine/tools';

const FREE_COLOR = '#4f9eff';

export function SimpleLineTool() {
  const addObject = useEditorStore((s) => s.addObject);
  const appendToLine = useEditorStore((s) => s.appendToLine);
  const objects = useEditorStore((s) => s.scene.objects);

  const sketchPlane = useWorkPlaneStore((s) => s.sketchPlane);
  const { planeType, offset } = usePlaneStore();
  const getSnap = useSnapPoint();

  // Engine instance — stable across renders
  const engineRef = useRef<LineToolEngine>(null!);
  if (!engineRef.current) engineRef.current = new LineToolEngine();
  const engine = engineRef.current;

  // R3F rendering state (mirrors engine state)
  const [, forceRender] = useState(0);
  const rerender = useCallback(() => forceRender((n) => n + 1), []);

  const [snapResult, setSnapResult] = useState<SnapPreview | null>(null);
  const [inferLines, setInferLines] = useState<InferenceLine[]>([]);
  const [showPrompt, setShowPrompt] = useState(true);

  // Track active line ID for chaining (store-level concern, not engine)
  const activeLineIdRef = useRef<string | null>(null);

  // Wire engine commands to store
  useEffect(() => {
    engine.onCommand((cmd: ToolCommand) => {
      if (cmd.type === 'commit_line') {
        commitLine(cmd.from, cmd.to);
      } else if (cmd.type === 'append_point') {
        if (activeLineIdRef.current) {
          appendToLine(activeLineIdRef.current, cmd.point);
        } else {
          // Shouldn't happen, but handle gracefully
          const s = engine.state.startWorld;
          if (s) commitLine(s, cmd.point);
        }
      }
      syncDrawState();
      rerender();
    });
    return () => { engine.reset(); };
  }, []);

  // Keyboard handling — delegates to engine
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (engine.keyDown(e.key)) {
        e.preventDefault();
        syncDrawState();
        rerender();
      }
    }
    function onTouchAction(e: Event) {
      if ((e as CustomEvent).detail === 'cancel') {
        engine.reset();
        activeLineIdRef.current = null;
        setShowPrompt(true);
        syncDrawState();
        rerender();
      }
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('touch-action', onTouchAction);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touch-action', onTouchAction);
    };
  }, []);

  // Plane mesh positioning (legacy compat)
  let planeRotation: Vec3 = [-Math.PI / 2, 0, 0];
  let planePosition: Vec3 = [0, offset, 0];
  if (planeType === 'xz') { planeRotation = [0, 0, 0]; planePosition = [0, 0, offset]; }
  else if (planeType === 'yz') { planeRotation = [0, Math.PI / 2, 0]; planePosition = [offset, 0, 0]; }

  // ─── Event handlers (thin: snap → engine → rerender) ─────────────────────

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    setShowPrompt(false);

    // Handle dimension panel overrides
    if (drawState.override) {
      const ov = drawState.override;
      const sp = useWorkPlaneStore.getState().sketchPlane;
      let w3d: Vec3 | null = null;
      if (ov.type === 'start' && !engine.state.startWorld) {
        w3d = uvToWorld(ov.x, ov.z, sp);
      } else if (ov.type === 'end' && engine.state.startWorld) {
        w3d = uvToWorld(ov.x, ov.z, sp);
      } else if (ov.type === 'length' && engine.state.startWorld && engine.state.previewWorld) {
        const s = engine.state.startWorld, p = engine.state.previewWorld;
        const d = dist3(s, p);
        if (d > 0.01) w3d = [s[0] + ((p[0] - s[0]) / d) * ov.value, s[1] + ((p[1] - s[1]) / d) * ov.value, s[2] + ((p[2] - s[2]) / d) * ov.value];
      }
      drawState.override = null;
      if (w3d) {
        const sp2 = useWorkPlaneStore.getState().sketchPlane;
        engine.pointerDown({ world: w3d, isGeometrySnap: false }, sp2);
        syncDrawState();
        rerender();
        return;
      }
    }

    const snap = getSnap(e.nativeEvent);
    if (!snap) return;
    setSnapResult(snap);

    const sp = useWorkPlaneStore.getState().sketchPlane;
    engine.pointerDown({ world: snap.projectedPoint as Vec3, isGeometrySnap: snap.target.type !== 'plane' && snap.target.type !== 'grid' }, sp);
    syncDrawState();
    rerender();
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const snap = getSnap(e.nativeEvent);
    if (!snap) { setSnapResult(null); return; }
    setSnapResult(snap);

    const sp = useWorkPlaneStore.getState().sketchPlane;
    engine.pointerMove({ world: snap.projectedPoint as Vec3, isGeometrySnap: snap.target.type !== 'plane' && snap.target.type !== 'grid' }, sp);

    // Inference lines (still UV-based for now)
    const st = engine.state;
    if (st.startWorld && st.previewWorld) {
      const startUV = worldToPlaneUV(st.startWorld, planeType);
      const endUV = worldToPlaneUV(st.previewWorld, planeType);
      setInferLines(snap.target.type === 'plane' || snap.target.type === 'grid'
        ? computeInferenceLines(endUV, objects, startUV)
        : []);
    }

    syncDrawState();
    rerender();
  }

  // ─── Store dispatch (geometry creation) ──────────────────────────────────

  function commitLine(aWorld: Vec3, bWorld: Vec3) {
    if (activeLineIdRef.current) {
      appendToLine(activeLineIdRef.current, bWorld);
      return;
    }

    const currentObjects = useEditorStore.getState().scene.objects;
    const TOPO_TOL = 0.01;
    for (const obj of currentObjects) {
      if (obj.type !== 'profile') continue;
      const p = obj as ProfileObject;
      if (p.closed || p.extrudeHeight !== 0 || !p.points3d || p.points3d.length < 2) continue;
      const last = p.points3d[p.points3d.length - 1];
      if (dist3(aWorld, last as Vec3) < TOPO_TOL) {
        activeLineIdRef.current = obj.id;
        appendToLine(obj.id, bWorld);
        return;
      }
      const first = p.points3d[0];
      if (dist3(aWorld, first as Vec3) < TOPO_TOL) {
        const merged = [...p.points3d].reverse() as Vec3[];
        merged.push(bWorld);
        useEditorStore.getState().updateObject(obj.id, { points3d: merged });
        activeLineIdRef.current = obj.id;
        return;
      }
    }

    const newId = uuid();
    activeLineIdRef.current = newId;
    addObject({
      id: newId, type: 'profile', shape: 'polygon', name: 'Line',
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      points3d: [aWorld, bWorld],
      points: [],
      closed: false, extrudeHeight: 0, visible: true, locked: false,
    } as ProfileObject);
  }

  // ─── Sync drawState (for dimension panel) ────────────────────────────────

  function syncDrawState() {
    const st = engine.state;
    if (st.startWorld) {
      const uv = worldToPlaneUV(st.startWorld, planeType);
      drawState.startX = uv[0]; drawState.startZ = uv[1];
      drawState.hasStart = true;
    } else {
      drawState.hasStart = false;
    }
    if (st.startWorld && st.previewWorld) {
      const uv = worldToPlaneUV(st.previewWorld, planeType);
      drawState.endX = uv[0]; drawState.endZ = uv[1];
      drawState.length = dist3(st.startWorld, st.previewWorld);
    } else {
      drawState.length = 0;
    }
    notifyDrawState();
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  const st = engine.state;
  const activeAxis = st.axisLock ?? st.inferredAxis;
  const lineColor = activeAxis ? AXIS_COLOR[activeAxis] : FREE_COLOR;
  const length = (st.startWorld && st.previewWorld) ? dist3(st.startWorld, st.previewWorld).toFixed(3) : null;
  const axisLabel = st.axisLock ? ` [${st.axisLock.toUpperCase()} locked]` : '';
  // Axis lock guide line: extends from start along locked axis
  const GUIDE_LEN = 50;
  const axisGuidePoints: [Vec3, Vec3] | null = (st.axisLock && st.startWorld)
    ? [
        [
          st.startWorld[0] - AXIS_DIR[st.axisLock][0] * GUIDE_LEN,
          st.startWorld[1] - AXIS_DIR[st.axisLock][1] * GUIDE_LEN,
          st.startWorld[2] - AXIS_DIR[st.axisLock][2] * GUIDE_LEN,
        ],
        [
          st.startWorld[0] + AXIS_DIR[st.axisLock][0] * GUIDE_LEN,
          st.startWorld[1] + AXIS_DIR[st.axisLock][1] * GUIDE_LEN,
          st.startWorld[2] + AXIS_DIR[st.axisLock][2] * GUIDE_LEN,
        ],
      ]
    : null;

  return (
    <>
      {showPrompt && !st.startWorld && (
        <Html center position={[0, 0, 0]} style={{ width: '100vw', height: '100vh', pointerEvents: 'none' }}>
          <FirstPointPrompt
            toolName="2-Line"
            hint="Click on the canvas to start drawing."
            mode="point"
            onConfirm={(x, z) => {
              const sp = useWorkPlaneStore.getState().sketchPlane;
              const w3d = uvToWorld(x, z, sp);
              engine.setStartPoint(w3d);
              setShowPrompt(false);
              syncDrawState();
              rerender();
            }}
            onDismiss={() => setShowPrompt(false)}
          />
        </Html>
      )}

      <mesh rotation={planeRotation} position={planePosition}
        onPointerDown={handlePointerDown} onPointerMove={handlePointerMove}>
        <planeGeometry args={[100, 100]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <InferenceLines lines={inferLines} />
      {snapResult && <SnapMarker snap={snapResult} />}

      {/* Axis lock guide line */}
      {axisGuidePoints && (
        <Line
          points={axisGuidePoints}
          color={lineColor}
          lineWidth={1}
          dashed
          dashSize={0.15}
          gapSize={0.1}
          depthTest={false}
        />
      )}

      {st.startWorld && (
        <mesh position={liftForPreview(st.startWorld, sketchPlane)}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshBasicMaterial color={st.chaining ? '#22c55e' : lineColor} depthTest={false} />
        </mesh>
      )}

      {st.startWorld && st.previewWorld && (
        <Line
          points={[liftForPreview(st.startWorld, sketchPlane), liftForPreview(st.previewWorld, sketchPlane)]}
          color={lineColor}
          lineWidth={2}
        />
      )}

      <Html center position={[0, 0, 0]} style={{ width: '100vw', pointerEvents: 'none', position: 'absolute', bottom: 40, left: 0 }}>
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 bg-white/90 border border-[#d0d0d0] text-[#333] text-[11px] px-3 py-1 rounded shadow-sm whitespace-nowrap flex items-center gap-3">
          {!st.startWorld ? (
            <span>Click to set start point</span>
          ) : (
            <>
              {length && (
                <span className="font-mono font-semibold" style={{ color: lineColor }}>
                  {st.typeBuffer ? `→ ${st.typeBuffer}m` : `${length}m`}
                </span>
                                                                                                                                                                              )}
              <span className="text-[#888]">
                {st.typeBuffer ? 'Type length + Enter' : `Click endpoint${axisLabel} · X/Y/Z lock axis · ↓ unlock · Type length · Esc cancel`}
              </span>
            </>
          )}
        </div>
      </Html>
    </>
  );
}

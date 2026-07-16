'use client';

import { useRef, useState, useEffect } from 'react';
import { Line, Html } from '@react-three/drei';
import { useSnapPoint } from '@/hooks/useSnapPoint';
import { SnapMarker } from '@/workspace/SnapMarker';
import { usePlaneStore } from '@/store/planeStore';
import type { SnapPreview } from '@/engine/snapManager';

interface MeasureSegment {
  start: [number, number];   // UV on active plane
  end: [number, number];
  start3d: [number, number, number];
  end3d: [number, number, number];
}

export function MeasureTool() {
  const getSnap = useSnapPoint();
  const { planeType, offset } = usePlaneStore();

  const [segments, setSegments] = useState<MeasureSegment[]>([]);
  const [startUV, setStartUV] = useState<[number, number] | null>(null);
  const [start3d, setStart3d] = useState<[number, number, number] | null>(null);
  const [snapResult, setSnapResult] = useState<SnapPreview | null>(null);
  const [previewUV, setPreviewUV] = useState<[number, number] | null>(null);
  const [preview3d, setPreview3d] = useState<[number, number, number] | null>(null);

  const planeTypeRef = useRef(planeType);

  // Reset on plane change
  useEffect(() => {
    if (planeTypeRef.current !== planeType) {
      planeTypeRef.current = planeType;
      setSegments([]);
      setStartUV(null);
      setStart3d(null);
    }
  }, [planeType]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSegments([]);
        setStartUV(null);
        setStart3d(null);
        setPreviewUV(null);
        setPreview3d(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  let planeRotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  let planePosition: [number, number, number] = [0, offset, 0];
  if (planeType === 'xz') { planeRotation = [0, 0, 0]; planePosition = [0, 0, offset]; }
  else if (planeType === 'yz') { planeRotation = [0, Math.PI / 2, 0]; planePosition = [offset, 0, 0]; }

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const snap = getSnap(e.nativeEvent);
    if (!snap) return;

    const uv = snap.uv;
    const pt3d = snap.projectedPoint;

    if (!startUV) {
      setStartUV(uv);
      setStart3d(pt3d);
    } else {
      const du = uv[0] - startUV[0], dv = uv[1] - startUV[1];
      if (Math.sqrt(du * du + dv * dv) < 0.001) return;
      setSegments(prev => [...prev, {
        start: startUV, end: uv,
        start3d: start3d!, end3d: pt3d,
      }]);
      // Chain: new start = this end
      setStartUV(uv);
      setStart3d(pt3d);
    }
  }

  function handlePointerMove(e: { nativeEvent: PointerEvent }) {
    const snap = getSnap(e.nativeEvent);
    if (!snap) { setSnapResult(null); return; }
    setSnapResult(snap);
    setPreviewUV(snap.uv);
    setPreview3d(snap.projectedPoint);
  }

  const totalLength = segments.reduce((sum, seg) => {
    const du = seg.end[0] - seg.start[0];
    const dv = seg.end[1] - seg.start[1];
    return sum + Math.sqrt(du * du + dv * dv);
  }, 0);

  return (
    <>
      <mesh
        rotation={planeRotation}
        position={planePosition}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <planeGeometry args={[200, 200]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {snapResult && <SnapMarker snap={snapResult} />}

      {/* Committed segments */}
      {segments.map((seg, i) => (
        <SegmentDisplay key={i} seg={seg} />
      ))}

      {/* Live preview segment */}
      {startUV && previewUV && start3d && preview3d && (
        <SegmentDisplay
          seg={{ start: startUV, end: previewUV, start3d: start3d, end3d: preview3d }}
          preview
        />
      )}

      {/* Start marker */}
      {start3d && (
        <mesh position={start3d}>
          <sphereGeometry args={[0.07, 12, 12]} />
          <meshBasicMaterial color="#f59e0b" depthTest={false} />
        </mesh>
      )}

      {/* Total length badge when multiple segments */}
      {segments.length > 1 && (
        <Html position={segments[segments.length - 1].end3d} style={{ pointerEvents: 'none' }}>
          <div style={{
            background: '#1e293b', color: '#f59e0b', fontSize: 11,
            padding: '2px 8px', borderRadius: 4, whiteSpace: 'nowrap',
            transform: 'translate(14px, -22px)', fontWeight: 700,
            border: '1px solid #f59e0b44',
          }}>
            Σ {totalLength.toFixed(3)} m
          </div>
        </Html>
      )}

      {/* Status bar */}
      <Html center position={[0, 0, 0]} style={{ width: '100vw', pointerEvents: 'none', position: 'absolute', bottom: 40, left: 0 }}>
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 bg-white/90 border border-[#d0d0d0] text-[#333] text-[11px] px-3 py-1 rounded shadow-sm whitespace-nowrap">
          {!startUV
            ? 'Click to set start point · Esc clear'
            : 'Click to measure · Click again to chain · Esc clear'}
        </div>
      </Html>
    </>
  );
}

function SegmentDisplay({ seg, preview = false }: { seg: MeasureSegment; preview?: boolean }) {
  const du = seg.end[0] - seg.start[0];
  const dv = seg.end[1] - seg.start[1];
  const length = Math.sqrt(du * du + dv * dv);
  if (length < 0.001) return null;

  const mid3d: [number, number, number] = [
    (seg.start3d[0] + seg.end3d[0]) / 2,
    (seg.start3d[1] + seg.end3d[1]) / 2,
    (seg.start3d[2] + seg.end3d[2]) / 2,
  ];

  return (
    <>
      <Line
        points={[seg.start3d, seg.end3d]}
        color="#f59e0b"
        lineWidth={preview ? 1.5 : 2}
        dashed={preview}
        dashSize={0.2}
        gapSize={0.1}
        depthTest={false}
        renderOrder={999}
      />
      {/* End dot */}
      <mesh position={seg.end3d}>
        <sphereGeometry args={[0.07, 12, 12]} />
        <meshBasicMaterial color="#f59e0b" depthTest={false} />
      </mesh>
      {/* Dimension label */}
      <Html position={mid3d} style={{ pointerEvents: 'none' }}>
        <div style={{
          background: preview ? 'rgba(245,158,11,0.15)' : 'rgba(245,158,11,0.92)',
          color: preview ? '#f59e0b' : '#1e293b',
          fontSize: 11,
          fontWeight: 600,
          padding: '1px 7px',
          borderRadius: 3,
          whiteSpace: 'nowrap',
          transform: 'translate(-50%, -18px)',
          border: preview ? '1px solid #f59e0b88' : 'none',
          userSelect: 'none',
        }}>
          {length.toFixed(3)} m
        </div>
      </Html>
    </>
  );
}

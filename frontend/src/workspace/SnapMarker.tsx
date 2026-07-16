'use client';

import { Html } from '@react-three/drei';
import type { SnapPreview } from '@/engine/snapManager';
import type { SnapResult } from '@/engine/snapping';
import { SnapType } from '@/engine/snapping';

// ─── Props: accepts either legacy SnapPreview or new SnapResult ──────────────

interface SnapMarkerLegacyProps { snap: SnapPreview; result?: never; }
interface SnapMarkerNewProps { result: SnapResult; snap?: never; }
type SnapMarkerProps = SnapMarkerLegacyProps | SnapMarkerNewProps;

// ─── Color / geometry maps ───────────────────────────────────────────────────

const SNAP_COLORS: Record<string, string> = {
  // SnapType enum values (same strings used by legacy)
  endpoint: '#22c55e',
  intersection: '#e11d48',
  midpoint: '#f59e0b',
  center: '#a855f7',
  nearest: '#3b82f6',
  grid: '#6b7280',
  none: '#6b7280',
  // Legacy-only type strings
  'selected-vertex': '#f59e0b',
  vertex: '#22c55e',
  edge: '#3b82f6',
  face: '#06b6d4',
  surface: '#6b7280',
  plane: '#6b7280',
};

const SNAP_GEOMETRY: Record<string, [number, number, number]> = {
  endpoint: [0.1, 0.15, 16],
  intersection: [0.1, 0.15, 4],
  midpoint: [0.08, 0.13, 4],
  center: [0.09, 0.14, 6],
  nearest: [0.07, 0.11, 3],
  // Legacy-only
  'selected-vertex': [0.12, 0.18, 4],
  vertex: [0.1, 0.15, 16],
  edge: [0.07, 0.11, 3],
  face: [0.07, 0.11, 6],
};

// ─── Component ───────────────────────────────────────────────────────────────

export function SnapMarker(props: SnapMarkerProps) {
  if (props.result) return <SnapMarkerNew result={props.result} />;
  if (props.snap) return <SnapMarkerLegacy snap={props.snap} />;
  return null;
}

function SnapMarkerNew({ result }: { result: SnapResult }) {
  if (result.type === SnapType.None) return null;

  const color = SNAP_COLORS[result.type] ?? '#6b7280';
  const geo = SNAP_GEOMETRY[result.type];

  return (
    <>
      <mesh position={result.world}>
        {geo ? (
          <ringGeometry args={[geo[0], geo[1], geo[2]]} />
        ) : (
          <ringGeometry args={[0.08, 0.13, 16]} />
        )}
        <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.9} />
      </mesh>

      {result.label && (
        <Html position={result.world} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              background: 'rgba(30,30,30,0.82)',
              color: '#fff',
              fontSize: 10,
              padding: '1px 6px',
              borderRadius: 3,
              whiteSpace: 'nowrap',
              transform: 'translate(12px, -10px)',
              userSelect: 'none',
            }}
          >
            {result.label}
          </div>
        </Html>
      )}
    </>
  );
}

/** @deprecated Legacy path — remove once all tools use SnapResult */
function SnapMarkerLegacy({ snap }: { snap: SnapPreview }) {
  const { target, actualPoint, label } = snap;
  const color = SNAP_COLORS[target.type] ?? '#6b7280';
  const geo = SNAP_GEOMETRY[target.type];

  return (
    <>
      <mesh position={actualPoint}>
        {geo ? (
          <ringGeometry args={[geo[0], geo[1], geo[2]]} />
        ) : (
          <ringGeometry args={[0.08, 0.13, 16]} />
        )}
        <meshBasicMaterial color={color} depthTest={false} transparent opacity={0.9} />
      </mesh>

      {label && (
        <Html position={actualPoint} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              background: 'rgba(30,30,30,0.82)',
              color: '#fff',
              fontSize: 10,
              padding: '1px 6px',
              borderRadius: 3,
              whiteSpace: 'nowrap',
              transform: 'translate(12px, -10px)',
              userSelect: 'none',
            }}
          >
            {label}
          </div>
        </Html>
      )}
    </>
  );
}

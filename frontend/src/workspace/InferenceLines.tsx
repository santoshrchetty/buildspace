'use client';

import { Line } from '@react-three/drei';
import type { InferenceLine } from '@/engine/inferenceLines';
import { usePlaneStore } from '@/store/planeStore';

const AXIS_COLOR: Record<string, string> = {
  u: '#ef4444',      // red — plane U axis
  v: '#22c55e',      // green — plane V axis
  diag1: '#3b82f6',  // blue — 45° diagonal
  diag2: '#3b82f6',  // blue — 45° diagonal
};

interface Props {
  lines: InferenceLine[];
}

export function InferenceLines({ lines }: Props) {
  const { planeType, offset } = usePlaneStore();

  if (lines.length === 0) return null;

  function to3D(u: number, v: number): [number, number, number] {
    if (planeType === 'xy') return [u, v, offset + 0.015];
    if (planeType === 'yz') return [offset + 0.015, v, u];
    return [u, offset + 0.015, v];
  }

  return (
    <>
      {lines.map((line, i) => (
        <Line
          key={i}
          points={[to3D(line.from[0], line.from[1]), to3D(line.to[0], line.to[1])]}
          color={AXIS_COLOR[line.axis]}
          lineWidth={1}
          dashed
          dashSize={0.2}
          gapSize={0.15}
          transparent
          opacity={0.6}
          depthTest={false}
          renderOrder={997}
        />
      ))}
    </>
  );
}

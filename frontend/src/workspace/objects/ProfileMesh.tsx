'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import type { ProfileObject } from '@/types';

interface Props {
  data: ProfileObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function ProfileMesh({ data, isSelected, onSelect }: Props) {
  const isOpen = !data.closed && data.shape === 'polygon' && data.extrudeHeight === 0;

  if (isOpen) {
    return <OpenLineMesh data={data} isSelected={isSelected} onSelect={onSelect} />;
  }

  return <SolidProfileMesh data={data} isSelected={isSelected} onSelect={onSelect} />;
}

/** Renders open polylines as a tube so they're visible and clickable */
function OpenLineMesh({ data, isSelected, onSelect }: Props) {
  const geometry = useMemo(() => {
    if (!data.points || data.points.length < 2) return new THREE.BufferGeometry();

    // Build a 3D path from the 2D points (on XZ plane)
    const pts = data.points.map((p) => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0);
    // Use straight segments
    return new THREE.TubeGeometry(curve, data.points.length - 1, 0.02, 4, false);
  }, [data.points]);

  return (
    <mesh
      geometry={geometry}
      position={data.position}
      rotation={data.rotation}
      scale={data.scale}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
      userData={{ objectId: data.id }}
    >
      <meshBasicMaterial color={isSelected ? '#60a5fa' : '#4f9eff'} />
    </mesh>
  );
}

/** Renders closed shapes and extruded profiles */
function SolidProfileMesh({ data, isSelected, onSelect }: Props) {
  const geometry = useMemo(() => {
    const shape = buildShape(data);
    if (!shape) return new THREE.BufferGeometry();

    // Add holes if present
    if (data.holes && data.holes.length > 0) {
      for (const hole of data.holes) {
        if (hole.length < 3) continue;
        const holePath = new THREE.Path();
        holePath.moveTo(hole[0][0], -hole[0][1]);
        for (let i = 1; i < hole.length; i++) {
          holePath.lineTo(hole[i][0], -hole[i][1]);
        }
        holePath.closePath();
        shape.holes.push(holePath);
      }
    }

    if (data.extrudeHeight > 0) {
      return new THREE.ExtrudeGeometry(shape, { depth: data.extrudeHeight, bevelEnabled: false });
    }
    return new THREE.ShapeGeometry(shape);
  }, [data.shape, data.points, data.holes, data.radius, data.segments, data.arcAngle, data.extrudeHeight, data.closed]);

  const rotation: [number, number, number] = [
    -Math.PI / 2 + data.rotation[0],
    data.rotation[1],
    data.rotation[2],
  ];

  return (
    <mesh
      geometry={geometry}
      position={data.position}
      rotation={rotation}
      scale={data.scale}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
      userData={{ objectId: data.id }}
    >
      <meshStandardMaterial
        color={isSelected ? '#60a5fa' : '#94a3b8'}
        side={THREE.DoubleSide}
        transparent={data.extrudeHeight === 0}
        opacity={data.extrudeHeight === 0 ? 0.6 : 1}
      />
    </mesh>
  );
}

function buildShape(data: ProfileObject): THREE.Shape | null {
  const shape = new THREE.Shape();

  switch (data.shape) {
    case 'polygon':
    case 'rectangle': {
      if (!data.points || data.points.length < 3) return null;
      shape.moveTo(data.points[0][0], -data.points[0][1]);
      for (let i = 1; i < data.points.length; i++) {
        shape.lineTo(data.points[i][0], -data.points[i][1]);
      }
      shape.closePath();
      break;
    }
    case 'circle': {
      if (!data.radius) return null;
      const segs = data.segments || 32;
      const r = data.radius;
      shape.moveTo(r, 0);
      for (let i = 1; i <= segs; i++) {
        const angle = (i / segs) * Math.PI * 2;
        shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      shape.closePath();
      break;
    }
    case 'arc': {
      if (!data.radius) return null;
      const segs = data.segments || 32;
      const r = data.radius;
      const sweep = data.arcAngle || Math.PI;
      const startAngle = (data as any).startAngle || 0;
      shape.moveTo(0, 0);
      for (let i = 0; i <= segs; i++) {
        const angle = startAngle + (i / segs) * sweep;
        shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      shape.closePath();
      break;
    }
    default:
      return null;
  }

  return shape;
}

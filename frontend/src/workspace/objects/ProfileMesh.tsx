'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { useEditorStore } from '@/store';
import { getProfilePlane, resolveWorldVertices, buildShapeFromPlane, buildCircleShapeFromPlane, planeToWorldMatrix } from '@/engine/sketchPlane';
import type { ProfileObject } from '@/types';

interface Props {
  data: ProfileObject;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function ProfileMesh({ data, isSelected, onSelect }: Props) {
  const isOpen = !data.closed && data.shape === 'polygon' && data.extrudeHeight === 0;
  if (isOpen) return <OpenLineMesh data={data} isSelected={isSelected} onSelect={onSelect} />;
  return <SolidProfileMesh data={data} isSelected={isSelected} onSelect={onSelect} />;
}

function OpenLineMesh({ data, isSelected, onSelect }: Props) {
  const materials = useEditorStore((s) => s.scene.materials);
  const matDef = materials.find((m) => m.id === data.materialId);
  const color = isSelected ? '#60a5fa' : (matDef?.color ?? '#4f9eff');

  const points = useMemo((): [number, number, number][] => {
    // Prefer verticesWorld as the single source of truth
    if (data.verticesWorld && data.verticesWorld.length >= 2) return data.verticesWorld;
    if (data.points3d && data.points3d.length >= 2) return data.points3d;
    // Legacy fallback
    if (!data.points || data.points.length < 2) return [];
    const rot0 = Math.abs(data.rotation[0]);
    const rot1 = Math.abs(data.rotation[1]);
    const isYZ = rot0 > Math.PI / 4 && rot1 > Math.PI / 4;
    const isXY = rot0 > Math.PI / 4 && rot1 < Math.PI / 4;
    const base = data.position;
    return data.points.map((p) => {
      if (isYZ) return [base[0], base[1] + p[1], base[2] + p[0]] as [number,number,number];
      if (isXY) return [base[0] + p[0], base[1] + p[1], base[2]] as [number,number,number];
      return [base[0] + p[0], base[1], base[2] + p[1]] as [number,number,number];
    });
  }, [data.verticesWorld, data.points3d, data.points, data.rotation, data.position]);

  if (points.length < 2) return null;

  return (
    <group
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
      userData={{ objectId: data.id }}
    >
      <Line points={points} color={color} lineWidth={isSelected ? 3 : 2} depthTest={false} />
      {points.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.04, 6, 6]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
      ))}
    </group>
  );
}

function SolidProfileMesh({ data, isSelected, onSelect }: Props) {
  const materials = useEditorStore((s) => s.scene.materials);
  const matDef = materials.find((m) => m.id === data.materialId);

  // When verticesWorld or plane is available, build geometry in world space directly.
  // Otherwise fall back to legacy local-space approach.
  const hasWorldData = !!(data.verticesWorld || data.plane);

  const geometry = useMemo(() => {
    if (hasWorldData) {
      return buildWorldGeometry(data);
    }
    return buildLegacyGeometry(data);
  }, [data.shape, data.points, data.verticesWorld, data.plane, data.holes, data.radius, data.segments, data.arcAngle, data.extrudeHeight, data.closed, data.extrudeDirection]);

  // When using world geometry, mesh has identity transform.
  // Legacy path still uses position/rotation/scale.
  const meshPosition: [number, number, number] = hasWorldData ? [0, 0, 0] : data.position;
  const meshRotation: [number, number, number] = hasWorldData
    ? [0, 0, 0]
    : [-Math.PI / 2 + data.rotation[0], data.rotation[1], data.rotation[2]];
  const meshScale: [number, number, number] = hasWorldData ? [1, 1, 1] : data.scale;

  const opacity = matDef?.opacity ?? 1;
  const isTransparent = opacity < 1 || data.extrudeHeight === 0;

  return (
    <mesh
      geometry={geometry}
      position={meshPosition}
      rotation={meshRotation}
      scale={meshScale}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
      userData={{ objectId: data.id }}
    >
      <meshStandardMaterial
        color={isSelected ? '#60a5fa' : (matDef?.color ?? '#d4dce8')}
        roughness={matDef?.roughness ?? 0.7}
        metalness={matDef?.metalness ?? 0}
        side={THREE.DoubleSide}
        transparent={isTransparent}
        opacity={isSelected ? 0.55 : (data.extrudeHeight === 0 ? opacity * 0.22 : opacity * 0.55)}
      />
    </mesh>
  );
}

/**
 * Build geometry in world space using plane metadata.
 * No position/rotation/scale transform needed on the mesh.
 */
function buildWorldGeometry(data: ProfileObject): THREE.BufferGeometry {
  const plane = getProfilePlane(data);
  let shape: THREE.Shape | null = null;

  if (data.shape === 'circle') {
    if (!data.radius) return new THREE.BufferGeometry();
    const center: [number, number, number] = data.verticesWorld
      ? [plane.origin[0], plane.origin[1], plane.origin[2]]
      : data.position;
    shape = buildCircleShapeFromPlane(center, data.radius, plane, data.segments || 32);
  } else if (data.shape === 'arc') {
    if (!data.radius) return new THREE.BufferGeometry();
    // Arc: use verticesWorld which includes center + boundary points
    const verts = resolveWorldVertices(data);
    if (!verts || verts.length < 3) return new THREE.BufferGeometry();
    shape = buildShapeFromPlane(verts, plane);
  } else {
    const verts = resolveWorldVertices(data);
    if (!verts || verts.length < 3) return new THREE.BufferGeometry();
    shape = buildShapeFromPlane(verts, plane);
  }

  if (!shape) return new THREE.BufferGeometry();

  if (data.holes && data.holes.length > 0) {
    for (const hole of data.holes) {
      if (hole.length < 3) continue;
      // Project hole points through plane UV
      const holePath = new THREE.Path();
      const h0 = uvFromLegacyHole(hole[0], plane, data);
      holePath.moveTo(h0[0], h0[1]);
      for (let i = 1; i < hole.length; i++) {
        const hi = uvFromLegacyHole(hole[i], plane, data);
        holePath.lineTo(hi[0], hi[1]);
      }
      holePath.closePath();
      shape.holes.push(holePath);
    }
  }

  let geo: THREE.BufferGeometry;
  if (data.extrudeHeight > 0) {
    geo = new THREE.ExtrudeGeometry(shape, { depth: data.extrudeHeight, bevelEnabled: false });
  } else {
    geo = new THREE.ShapeGeometry(shape);
  }

  // Place into world space using plane basis
  const m = planeToWorldMatrix(plane);
  if (data.extrudeHeight > 0 && data.extrudeDirection === -1) {
    const n = new THREE.Vector3(...plane.normal);
    const flipM = m.clone();
    flipM.setPosition(new THREE.Vector3(...plane.origin).addScaledVector(n, -data.extrudeHeight));
    const e = flipM.elements;
    e[8] = -e[8]; e[9] = -e[9]; e[10] = -e[10];
    geo.applyMatrix4(flipM);
  } else {
    geo.applyMatrix4(m);
  }

  geo.computeVertexNormals();
  return geo;
}

/** Convert legacy 2D hole point to plane UV coordinates */
function uvFromLegacyHole(pt: [number, number], plane: ReturnType<typeof getProfilePlane>, data: ProfileObject): [number, number] {
  // Holes are stored in local 2D space relative to profile center
  // Project them the same way as the main shape points
  const worldPt: [number, number, number] = [
    plane.origin[0] + pt[0] * plane.xAxis[0] + (-pt[1]) * plane.yAxis[0],
    plane.origin[1] + pt[0] * plane.xAxis[1] + (-pt[1]) * plane.yAxis[1],
    plane.origin[2] + pt[0] * plane.xAxis[2] + (-pt[1]) * plane.yAxis[2],
  ];
  // worldToUV to get back the UV for the shape
  const dx = worldPt[0] - plane.origin[0];
  const dy = worldPt[1] - plane.origin[1];
  const dz = worldPt[2] - plane.origin[2];
  return [
    dx * plane.xAxis[0] + dy * plane.xAxis[1] + dz * plane.xAxis[2],
    dx * plane.yAxis[0] + dy * plane.yAxis[1] + dz * plane.yAxis[2],
  ];
}

/**
 * Legacy geometry builder for profiles without verticesWorld/plane.
 * Uses local 2D points with position/rotation/scale on the mesh.
 */
function buildLegacyGeometry(data: ProfileObject): THREE.BufferGeometry {
  const shape = buildLegacyShape(data);
  if (!shape) return new THREE.BufferGeometry();

  if (data.holes && data.holes.length > 0) {
    for (const hole of data.holes) {
      if (hole.length < 3) continue;
      const holePath = new THREE.Path();
      holePath.moveTo(hole[0][0], -hole[0][1]);
      for (let i = 1; i < hole.length; i++) holePath.lineTo(hole[i][0], -hole[i][1]);
      holePath.closePath();
      shape.holes.push(holePath);
    }
  }

  if (data.extrudeHeight > 0) {
    return new THREE.ExtrudeGeometry(shape, { depth: data.extrudeHeight, bevelEnabled: false });
  }
  return new THREE.ShapeGeometry(shape);
}

function buildLegacyShape(data: ProfileObject): THREE.Shape | null {
  const shape = new THREE.Shape();

  switch (data.shape) {
    case 'polygon':
    case 'rectangle': {
      if (!data.points || data.points.length < 3) return null;
      shape.moveTo(data.points[0][0], -data.points[0][1]);
      for (let i = 1; i < data.points.length; i++) shape.lineTo(data.points[i][0], -data.points[i][1]);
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

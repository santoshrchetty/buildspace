'use client';

import { useRef, useState, useEffect, useMemo } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import type { CSGObject, FaceGroup } from '@/types';

interface SelectedFace {
  objectId: string;
  faceId: string;
  faceGroup: FaceGroup;
  vertices: Float32Array;
}

export function FaceJoinTool() {
  const { camera, gl, scene: threeScene } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const updateObject = useEditorStore((s) => s.updateObject);
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2(-999, -999));

  const [firstFace, setFirstFace] = useState<SelectedFace | null>(null);
  const [hoveredFace, setHoveredFace] = useState<SelectedFace | null>(null);

  // Track pointer
  useEffect(() => {
    const canvas = gl.domElement;
    function onMove(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      pointer.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }
    canvas.addEventListener('pointermove', onMove);
    return () => canvas.removeEventListener('pointermove', onMove);
  }, [gl]);

  // Hover highlight
  useFrame(() => {
    raycaster.current.setFromCamera(pointer.current, camera);
    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.userData?.objectId) meshes.push(child);
    });
    const hits = raycaster.current.intersectObjects(meshes, false);
    if (hits.length > 0 && hits[0].face) {
      const resolved = resolveHit(hits[0]);
      setHoveredFace(resolved);
    } else {
      setHoveredFace(null);
    }
  });

  function resolveHit(hit: THREE.Intersection): SelectedFace | null {
    const mesh = hit.object as THREE.Mesh;
    const id = mesh.userData.objectId as string;
    if (!id) return null;
    const obj = objectsRef.current.find((o) => o.id === id);
    if (!obj || obj.type !== 'csg') return null;
    const csg = obj as CSGObject;
    if (!csg.faces?.length) return null;

    const hitTriIdx = hit.faceIndex ?? 0;
    const faceGroup = csg.faces.find((f) => f.triIndices.includes(hitTriIdx));
    if (!faceGroup) return null;

    // Build highlight verts
    const verts: number[] = [];
    for (const triIdx of faceGroup.triIndices) {
      const base = triIdx * 9;
      for (let k = 0; k < 9; k++) verts.push(csg.vertices[base + k]);
    }

    return { objectId: id, faceId: faceGroup.id, faceGroup, vertices: new Float32Array(verts) };
  }

  // Click handler
  useEffect(() => {
    const canvas = gl.domElement;
    function onDown(e: PointerEvent) {
      if (e.button !== 0) return;
      if (!hoveredFace) return;

      if (!firstFace) {
        setFirstFace(hoveredFace);
      } else {
        // Attempt join
        if (hoveredFace.objectId === firstFace.objectId && hoveredFace.faceId !== firstFace.faceId) {
          joinFaces(firstFace, hoveredFace);
        }
        setFirstFace(null);
      }
    }
    canvas.addEventListener('pointerdown', onDown);
    return () => canvas.removeEventListener('pointerdown', onDown);
  }, [gl, hoveredFace, firstFace]);

  // Escape to cancel
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setFirstFace(null); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function joinFaces(a: SelectedFace, b: SelectedFace) {
    const obj = objectsRef.current.find((o) => o.id === a.objectId) as CSGObject | undefined;
    if (!obj || !obj.faces) return;

    const faceA = obj.faces.find(f => f.id === a.faceId);
    const faceB = obj.faces.find(f => f.id === b.faceId);
    if (!faceA || !faceB) return;

    // Check coplanarity
    const nA = new THREE.Vector3(...faceA.normal);
    const nB = new THREE.Vector3(...faceB.normal);
    if (nA.dot(nB) < 0.99) return; // Not coplanar normals

    // Check same plane distance
    const baseA = faceA.triIndices[0] * 9;
    const baseB = faceB.triIndices[0] * 9;
    const ptA = new THREE.Vector3(obj.vertices[baseA], obj.vertices[baseA+1], obj.vertices[baseA+2]);
    const ptB = new THREE.Vector3(obj.vertices[baseB], obj.vertices[baseB+1], obj.vertices[baseB+2]);
    if (Math.abs(nA.dot(ptA) - nA.dot(ptB)) > 0.01) return; // Not on same plane

    // Merge: combine triIndices, merge outerLoops
    const mergedTriIndices = [...faceA.triIndices, ...faceB.triIndices];

    // Merge loops: find shared edge and stitch outer loops
    const mergedOuterLoop = mergeLoops(faceA.outerLoop, faceB.outerLoop);
    const mergedHoles = [...(faceA.holes || []), ...(faceB.holes || [])];

    const mergedFace: FaceGroup = {
      id: uuid(),
      triIndices: mergedTriIndices,
      normal: faceA.normal,
      outerLoop: mergedOuterLoop,
      holes: mergedHoles,
    };

    // Replace the two faces with the merged one
    const newFaces = obj.faces.filter(f => f.id !== a.faceId && f.id !== b.faceId);
    newFaces.push(mergedFace);

    updateObject(obj.id, { faces: newFaces });
  }

  function mergeLoops(loopA: number[][], loopB: number[][]): number[][] {
    if (!loopA?.length || !loopB?.length) return loopA?.length ? loopA : loopB || [];

    // Find shared edge between the two loops
    const EPS = 0.002;

    function dist(a: number[], b: number[]): number {
      return Math.sqrt((a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2);
    }

    // Find indices in loopA and loopB where they share consecutive vertices
    for (let ia = 0; ia < loopA.length; ia++) {
      const ia2 = (ia + 1) % loopA.length;
      for (let ib = 0; ib < loopB.length; ib++) {
        const ib2 = (ib + 1) % loopB.length;
        // Check if edge A[ia]->A[ia2] matches B[ib]->B[ib2] (reversed direction)
        if (dist(loopA[ia], loopB[ib2]) < EPS && dist(loopA[ia2], loopB[ib]) < EPS) {
          // Stitch: walk loopA skipping shared edge, then walk loopB skipping shared edge
          const merged: number[][] = [];
          // Walk loopA from ia2 to ia (skipping the shared edge ia->ia2)
          for (let k = 0; k < loopA.length - 1; k++) {
            const idx = (ia2 + k) % loopA.length;
            merged.push(loopA[idx]);
          }
          // Walk loopB from ib2 to ib (skipping the shared edge ib->ib2)
          for (let k = 0; k < loopB.length - 1; k++) {
            const idx = (ib2 + k) % loopB.length;
            merged.push(loopB[idx]);
          }
          return merged;
        }
        // Check other direction: A[ia]->A[ia2] matches B[ib]->B[ib2] (same direction)
        if (dist(loopA[ia], loopB[ib]) < EPS && dist(loopA[ia2], loopB[ib2]) < EPS) {
          const merged: number[][] = [];
          for (let k = 0; k < loopA.length - 1; k++) {
            const idx = (ia2 + k) % loopA.length;
            merged.push(loopA[idx]);
          }
          for (let k = 0; k < loopB.length - 1; k++) {
            const idx = (ib2 + k) % loopB.length;
            merged.push(loopB[idx]);
          }
          return merged;
        }
      }
    }

    // No shared edge found — just return loopA (can't merge)
    return loopA;
  }

  // Highlight geometries
  const firstHighlightGeo = useMemo(() => {
    if (!firstFace) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(firstFace.vertices, 3));
    geo.computeVertexNormals();
    return geo;
  }, [firstFace]);

  const hoverHighlightGeo = useMemo(() => {
    if (!hoveredFace) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(hoveredFace.vertices, 3));
    geo.computeVertexNormals();
    return geo;
  }, [hoveredFace]);

  return (
    <>
      {/* First selected face - green */}
      {firstHighlightGeo && (
        <mesh geometry={firstHighlightGeo} renderOrder={999}>
          <meshBasicMaterial color="#22c55e" transparent opacity={0.5} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {/* Hovered face - orange */}
      {hoverHighlightGeo && (
        <mesh geometry={hoverHighlightGeo} renderOrder={998}>
          <meshBasicMaterial color="#ffaa00" transparent opacity={0.3} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {firstFace
            ? 'Click second coplanar face to join. Esc to cancel.'
            : 'Click first face to join.'}
        </div>
      </Html>
    </>
  );
}

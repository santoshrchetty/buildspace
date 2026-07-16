'use client';

import { useRef, useState, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { bvhUnion, bvhSubtract } from '@/engine/bvhCsg';
import { rebuildMeshWithFaces } from '@/engine/faceGroups';
import { profileToPolygon, boolean2DDifference, boolean2DUnion, booleanDifferenceWorld, booleanUnionWorld } from '@/engine/boolean2d';
import type { CSGObject, ProfileObject } from '@/types';

type Mode = 'join' | 'cut';

export function BooleanTool({ mode }: { mode: Mode }) {
  const { camera, gl, scene: threeScene } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const raycaster = useRef(new THREE.Raycaster());

  const [firstId, setFirstId] = useState<string | null>(null);

  // Reset on mode change
  useEffect(() => { setFirstId(null); }, [mode]);

  // Escape to cancel
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setFirstId(null); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function handlePointerDown(e: { stopPropagation: () => void; nativeEvent: PointerEvent }) {
    e.stopPropagation();
    const rect = gl.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((e.nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.current.setFromCamera(mouse, camera);

    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.userData?.objectId) {
        meshes.push(child);
      }
    });

    const hits = raycaster.current.intersectObjects(meshes, false);
    if (hits.length === 0) return;

    const hitId = hits[0].object.userData.objectId;
    if (!hitId) return;

    if (!firstId) {
      setFirstId(hitId);
    } else {
      if (hitId === firstId) return;
      performBoolean(firstId, hitId);
      setFirstId(null);
    }
  }

  function performBoolean(idA: string, idB: string) {
    const objA = objects.find(o => o.id === idA);
    const objB = objects.find(o => o.id === idB);
    if (!objA || !objB) return;

    // Check if both are flat profiles (2D boolean)
    const isFlat2D = isFlatProfile(objA) && isFlatProfile(objB);
    if (isFlat2D) {
      perform2DBoolean(objA as ProfileObject, objB as ProfileObject);
      return;
    }

    // 3D CSG path
    perform3DBoolean(idA, idB);
  }

  function isFlatProfile(obj: any): boolean {
    return obj.type === 'profile' && (obj.extrudeHeight === 0 || !obj.extrudeHeight);
  }

  function perform2DBoolean(a: ProfileObject, b: ProfileObject) {
    const worldResults = mode === 'join'
      ? booleanUnionWorld(a, b)
      : booleanDifferenceWorld(a, b);

    if (worldResults.length === 0) return;

    // Delete originals
    deleteObject(a.id);
    deleteObject(b.id);

    // Create new profile(s) from world-space results
    for (const result of worldResults) {
      if (result.outerLoopWorld.length < 3) continue;

      // Compute centroid for position
      const cx = result.outerLoopWorld.reduce((s, p) => s + p[0], 0) / result.outerLoopWorld.length;
      const cy = result.outerLoopWorld.reduce((s, p) => s + p[1], 0) / result.outerLoopWorld.length;
      const cz = result.outerLoopWorld.reduce((s, p) => s + p[2], 0) / result.outerLoopWorld.length;

      const newObj: ProfileObject = {
        id: uuid(),
        type: 'profile',
        shape: 'polygon',
        name: mode === 'join' ? 'Joined' : 'Cut',
        position: [cx, cy, cz],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        verticesWorld: result.outerLoopWorld,
        plane: result.plane,
        closed: true,
        extrudeHeight: 0,
        visible: true,
        locked: false,
      };

      addObject(newObj);

      // Create hole profiles if any
      // (holes are stored as separate profiles or as metadata — here we store on the main profile)
      // For now, holes are not separately created; they'd need the holes field on the profile
    }
  }

  function perform3DBoolean(idA: string, idB: string) {
    // Find the meshes in the Three.js scene
    let meshA: THREE.Mesh | null = null;
    let meshB: THREE.Mesh | null = null;

    threeScene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData?.objectId === idA) meshA = mesh;
      if (mesh.userData?.objectId === idB) meshB = mesh;
    });

    if (!meshA || !meshB) return;

    // Get world matrices
    (meshA as THREE.Mesh).updateMatrixWorld(true);
    (meshB as THREE.Mesh).updateMatrixWorld(true);

    const geomA = (meshA as THREE.Mesh).geometry;
    const geomB = (meshB as THREE.Mesh).geometry;
    const matA = (meshA as THREE.Mesh).matrixWorld;
    const matB = (meshB as THREE.Mesh).matrixWorld;

    // Perform BVH-CSG operation
    const resultGeom = mode === 'join'
      ? bvhUnion(geomA, matA, geomB, matB)
      : bvhSubtract(geomA, matA, geomB, matB);

    // Extract vertex data
    const posAttr = resultGeom.getAttribute('position');
    const normAttr = resultGeom.getAttribute('normal');
    if (!posAttr || posAttr.count === 0) return;

    const vertices = Array.from(posAttr.array as Float32Array);
    const normals = Array.from(normAttr.array as Float32Array);

    // Rebuild with clean face groups (retrangulates faces with holes)
    const rebuilt = rebuildMeshWithFaces(vertices, normals);

    // Create new CSG object at origin (vertices are in world space)
    const csgObj: CSGObject = {
      id: uuid(),
      type: 'csg',
      name: mode === 'join' ? 'Joined' : 'Cut',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      vertices: rebuilt.vertices,
      normals: rebuilt.normals,
      faces: rebuilt.faces,
      visible: true,
      locked: false,
    };

    deleteObject(idA);
    deleteObject(idB);
    addObject(csgObj);
  }

  const label = mode === 'join' ? 'Join' : 'Cut';
  const instruction = !firstId
    ? `Click first object to ${label.toLowerCase()}`
    : `Click second object to ${label.toLowerCase()} ${mode === 'cut' ? 'from first' : 'with'}`;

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

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-sm px-4 py-2 rounded-lg whitespace-nowrap pointer-events-none">
          {instruction}. Esc to cancel.
        </div>
      </Html>

      {/* Highlight first selected object */}
      {firstId && <HighlightObject objectId={firstId} />}
    </>
  );
}

function HighlightObject({ objectId }: { objectId: string }) {
  const { scene: threeScene } = useThree();
  const [pos, setPos] = useState<[number, number, number]>([0, 0, 0]);
  const [size, setSize] = useState<[number, number, number]>([1, 1, 1]);

  useEffect(() => {
    const timer = requestAnimationFrame(() => {
      let mesh: THREE.Object3D | null = null;
      threeScene.traverse((child) => {
        if (child.userData?.objectId === objectId) mesh = child;
      });
      if (!mesh) return;
      const box = new THREE.Box3().setFromObject(mesh);
      const center = new THREE.Vector3();
      const s = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(s);
      setPos([center.x, center.y, center.z]);
      setSize([s.x + 0.05, s.y + 0.05, s.z + 0.05]);
    });
    return () => cancelAnimationFrame(timer);
  }, [objectId, threeScene]);

  return (
    <mesh position={pos} renderOrder={998}>
      <boxGeometry args={size} />
      <meshBasicMaterial color="#f59e0b" wireframe depthTest={false} />
    </mesh>
  );
}

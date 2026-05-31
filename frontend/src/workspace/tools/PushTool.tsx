'use client';

import { useRef, useState, useEffect, useMemo } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';
import { useEditorStore } from '@/store';
import { EDITOR } from '@/constants';
import { buildFaceGroups } from '@/engine/faceGroups';
import { bvhSubtract } from '@/engine/bvhCsg';
import type { CSGObject, FaceGroup } from '@/types';

interface HoveredFace {
  objectId: string;
  faceId: string;
  triIndices: number[];
  normal: THREE.Vector3;
  center: THREE.Vector3;
  outline: THREE.Vector3[];
  holes: THREE.Vector3[][];
  vertices: Float32Array;
}

export function PushTool() {
  const { camera, gl, scene: threeScene } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const addObject = useEditorStore((s) => s.addObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2(-999, -999));

  const [hovered, setHovered] = useState<HoveredFace | null>(null);
  const hoveredRef = useRef<HoveredFace | null>(null);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const [startX, setStartX] = useState(0);
  const [startY, setStartY] = useState(0);
  const [screenDir, setScreenDir] = useState<{ x: number; y: number }>({ x: 0, y: -1 });
  const [delta, setDelta] = useState(0);
  const deltaRef = useRef(0);
  const [activeFace, setActiveFace] = useState<HoveredFace | null>(null);
  const [previewGeo, setPreviewGeo] = useState<THREE.BufferGeometry | null>(null);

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

  function resolveFace(hit: THREE.Intersection): HoveredFace | null {
    const mesh = hit.object as THREE.Mesh;
    const id = mesh.userData.objectId as string;
    if (!id) return null;
    const obj = objectsRef.current.find((o) => o.id === id);
    if (!obj) return null;
    const hitTriIdx = hit.faceIndex ?? 0;

    if (obj.type === 'csg' && (obj as CSGObject).faces?.length) {
      const csg = obj as CSGObject;
      const faceGroup = csg.faces!.find((f) => f.triIndices.includes(hitTriIdx));
      if (!faceGroup) return null;
      return buildHoveredFace(id, csg, faceGroup);
    }

    return convertAndResolveFace(hit, mesh, obj);
  }

  function buildHoveredFace(objectId: string, csg: CSGObject, face: FaceGroup): HoveredFace {
    const verts: number[] = [];
    const worldVerts: THREE.Vector3[] = [];
    for (const triIdx of face.triIndices) {
      const base = triIdx * 9;
      const v0 = new THREE.Vector3(csg.vertices[base], csg.vertices[base+1], csg.vertices[base+2]);
      const v1 = new THREE.Vector3(csg.vertices[base+3], csg.vertices[base+4], csg.vertices[base+5]);
      const v2 = new THREE.Vector3(csg.vertices[base+6], csg.vertices[base+7], csg.vertices[base+8]);
      verts.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
      worldVerts.push(v0, v1, v2);
    }

    const center = new THREE.Vector3();
    for (const v of worldVerts) center.add(v);
    center.divideScalar(worldVerts.length);

    const normal = new THREE.Vector3(...face.normal);

    const outline = face.outerLoop && face.outerLoop.length >= 3
      ? face.outerLoop.map(p => new THREE.Vector3(p[0], p[1], p[2]))
      : extractLargestLoop(worldVerts);

    const holes = (face.holes || []).map(hole =>
      hole.map(p => new THREE.Vector3(p[0], p[1], p[2]))
    );

    return { objectId, faceId: face.id, triIndices: face.triIndices, normal, center, outline, holes, vertices: new Float32Array(verts) };
  }

  function convertAndResolveFace(hit: THREE.Intersection, mesh: THREE.Mesh, obj: any): HoveredFace | null {
    const geo = mesh.geometry;
    const posAttr = geo.getAttribute('position');
    const indexAttr = geo.index;
    if (!posAttr) return null;
    const triCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
    const hitTriIdx = hit.faceIndex ?? 0;

    const vertices: number[] = [];
    const normals: number[] = [];
    for (let i = 0; i < triCount; i++) {
      const i0 = indexAttr ? indexAttr.getX(i * 3) : i * 3;
      const i1 = indexAttr ? indexAttr.getX(i * 3 + 1) : i * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(i * 3 + 2) : i * 3 + 2;
      const v0 = new THREE.Vector3().fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld);
      const v1 = new THREE.Vector3().fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld);
      const v2 = new THREE.Vector3().fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld);
      const n = new THREE.Vector3().crossVectors(v1.clone().sub(v0), v2.clone().sub(v0)).normalize();
      vertices.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
      normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    }

    const faces = buildFaceGroups(vertices);
    const csgObj: CSGObject = {
      id: uuid(), type: 'csg', name: obj.name,
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      vertices, normals, faces, visible: true, locked: false,
    };

    deleteObject(obj.id);
    addObject(csgObj);

    const faceGroup = faces.find((f) => f.triIndices.includes(hitTriIdx));
    if (!faceGroup) return null;
    return buildHoveredFace(csgObj.id, csgObj, faceGroup);
  }

  useFrame(() => {
    if (draggingRef.current) return;
    raycaster.current.setFromCamera(pointer.current, camera);
    const meshes: THREE.Object3D[] = [];
    threeScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.userData?.objectId) meshes.push(child);
    });
    const hits = raycaster.current.intersectObjects(meshes, false);
    if (hits.length > 0 && hits[0].face) {
      const face = resolveFace(hits[0]);
      hoveredRef.current = face;
      setHovered(face);
    } else {
      hoveredRef.current = null;
      setHovered(null);
    }
  });

  function extractLargestLoop(tris: THREE.Vector3[]): THREE.Vector3[] {
    const edgeMap = new Map<string, { a: THREE.Vector3; b: THREE.Vector3; count: number }>();
    function vk(v: THREE.Vector3) { return `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`; }
    function ek(a: THREE.Vector3, b: THREE.Vector3) { const ak = vk(a), bk = vk(b); return ak < bk ? `${ak}|${bk}` : `${bk}|${ak}`; }

    for (let i = 0; i < tris.length; i += 3) {
      for (const [a, b] of [[tris[i], tris[i+1]], [tris[i+1], tris[i+2]], [tris[i+2], tris[i]]] as [THREE.Vector3, THREE.Vector3][]) {
        const k = ek(a, b);
        const ex = edgeMap.get(k);
        if (ex) ex.count++; else edgeMap.set(k, { a: a.clone(), b: b.clone(), count: 1 });
      }
    }

    const boundary: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (const e of edgeMap.values()) { if (e.count === 1) boundary.push(e); }
    if (boundary.length === 0) return [];

    const loops: THREE.Vector3[][] = [];
    const used = new Set<number>();
    while (used.size < boundary.length) {
      let si = -1;
      for (let i = 0; i < boundary.length; i++) { if (!used.has(i)) { si = i; break; } }
      if (si === -1) break;
      const loop: THREE.Vector3[] = [boundary[si].a, boundary[si].b];
      used.add(si);
      for (let iter = 0; iter < boundary.length; iter++) {
        const last = loop[loop.length - 1];
        let found = false;
        for (let i = 0; i < boundary.length; i++) {
          if (used.has(i)) continue;
          if (boundary[i].a.distanceTo(last) < 0.002) { loop.push(boundary[i].b); used.add(i); found = true; break; }
          else if (boundary[i].b.distanceTo(last) < 0.002) { loop.push(boundary[i].a); used.add(i); found = true; break; }
        }
        if (!found) break;
      }
      if (loop.length > 2 && loop[0].distanceTo(loop[loop.length-1]) < 0.002) loop.pop();
      if (loop.length >= 3) loops.push(loop);
    }
    if (loops.length === 0) return [];
    let largest = loops[0];
    for (const l of loops) { if (l.length > largest.length) largest = l; }
    return largest;
  }

  // Drag handlers
  useEffect(() => {
    const canvas = gl.domElement;
    function onDown(e: PointerEvent) {
      if (e.button !== 0) return;
      const h = hoveredRef.current;
      if (!h || h.outline.length < 3) return;
      const center = h.center.clone();
      const tip = center.clone().add(h.normal);
      const sc = center.clone().project(camera);
      const st = tip.clone().project(camera);
      const dx = st.x - sc.x, dy = st.y - sc.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      setActiveFace(h);
      setStartX(e.clientX); setStartY(e.clientY);
      setScreenDir({ x: dx / len, y: dy / len });
      setDragging(true); draggingRef.current = true;
      setDelta(0); deltaRef.current = 0;
      setPreviewGeo(null);
    }
    canvas.addEventListener('pointerdown', onDown);
    return () => canvas.removeEventListener('pointerdown', onDown);
  }, [gl, camera]);

  useEffect(() => {
    if (!dragging || !activeFace) return;
    const h = activeFace;
    const dir = screenDir;
    function onMove(e: PointerEvent) {
      const dxPx = e.clientX - startX;
      const dyPx = -(e.clientY - startY);
      const projected = (dxPx * dir.x + dyPx * dir.y) * 0.02;
      const raw = -projected;
      const snapped = Math.max(0, Math.round(raw / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT);
      setDelta(snapped); deltaRef.current = snapped;
      if (snapped > 0.01 && h.outline.length >= 3) {
        setPreviewGeo(buildPreview(h.outline, h.holes, h.normal, snapped));
      } else { setPreviewGeo(null); }
    }
    function onUp() {
      const finalDelta = deltaRef.current;
      if (finalDelta > 0.01 && h.outline.length >= 3) applyPush(h, finalDelta);
      setDragging(false); draggingRef.current = false;
      setActiveFace(null); setPreviewGeo(null); deltaRef.current = 0;
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
  }, [dragging, activeFace, startX, startY, screenDir]);

  function buildPreview(outline: THREE.Vector3[], holes: THREE.Vector3[][], normal: THREE.Vector3, depth: number): THREE.BufferGeometry {
    const positions: number[] = [];
    const offset = normal.clone().negate().multiplyScalar(depth);

    addLoopSideWalls(positions, outline, offset);
    for (const hole of holes) addLoopSideWalls(positions, hole, offset);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function addLoopSideWalls(positions: number[], loop: THREE.Vector3[], offset: THREE.Vector3) {
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = loop[i], b = loop[j];
      const c = b.clone().add(offset), d = a.clone().add(offset);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    }
  }

  function applyPush(h: HoveredFace, depth: number) {
    const obj = objectsRef.current.find((o) => o.id === h.objectId) as CSGObject | undefined;
    if (!obj || obj.type !== 'csg' || !obj.faces) return;

    // Build proper source geometry with valid normals
    const sourceGeo = new THREE.BufferGeometry();
    sourceGeo.setAttribute('position', new THREE.Float32BufferAttribute(obj.vertices, 3));
    sourceGeo.setAttribute('normal', new THREE.Float32BufferAttribute(obj.normals, 3));
    sourceGeo.computeVertexNormals(); // Ensure valid normals

    // Build cutter solid
    const cutterGeo = buildCutterSolid(h.outline, h.holes, h.normal, depth);
    cutterGeo.computeVertexNormals(); // Ensure valid normals

    // Perform CSG subtract
    try {
      const resultGeo = bvhSubtract(sourceGeo, new THREE.Matrix4(), cutterGeo, new THREE.Matrix4());
      const posAttr = resultGeo.getAttribute('position');
      const normAttr = resultGeo.getAttribute('normal');
      
      if (!posAttr || posAttr.count === 0) {
        console.error('CSG operation produced empty geometry');
        return;
      }

      const resultVertices = Array.from(posAttr.array as Float32Array);
      const resultNormals = normAttr ? Array.from(normAttr.array as Float32Array) : [];
      
      // Rebuild face groups
      const faces = buildFaceGroups(resultVertices);

      const csgObj: CSGObject = {
        id: uuid(),
        type: 'csg',
        name: obj.name,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        vertices: resultVertices,
        normals: resultNormals.length > 0 ? resultNormals : resultVertices,
        faces,
        visible: true,
        locked: false,
      };

      deleteObject(h.objectId);
      addObject(csgObj);
    } catch (error) {
      console.error('CSG operation failed:', error);
    }
  }

  function buildCutterSolid(outline: THREE.Vector3[], holes: THREE.Vector3[][], normal: THREE.Vector3, depth: number): THREE.BufferGeometry {
    const positions: number[] = [];
    const offset = normal.clone().negate().multiplyScalar(depth);

    // Build side walls for outer loop
    addCutterWalls(positions, outline, offset, normal);
    
    // Build side walls for holes
    for (const hole of holes) {
      addCutterWalls(positions, hole, offset, normal);
    }

    // Add front cap (at original surface)
    const frontCap = triangulateCap(outline, holes, normal);
    positions.push(...frontCap);

    // Add back cap (at pushed depth)
    const backOutline = outline.map(v => v.clone().add(offset));
    const backHoles = holes.map(hole => hole.map(v => v.clone().add(offset)));
    const backCap = triangulateCap(backOutline, backHoles, normal.clone().negate());
    positions.push(...backCap);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return geo;
  }

  function addCutterWalls(positions: number[], loop: THREE.Vector3[], offset: THREE.Vector3, normal: THREE.Vector3) {
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = loop[i], b = loop[j];
      const c = b.clone().add(offset), d = a.clone().add(offset);
      
      // Check winding to ensure outward-facing normals
      const edge = b.clone().sub(a);
      const testNormal = new THREE.Vector3().crossVectors(edge, offset).normalize();
      
      if (testNormal.dot(normal) < 0) {
        // Correct winding
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      } else {
        // Flip winding
        positions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        positions.push(a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
      }
    }
  }

  function triangulateCap(outline: THREE.Vector3[], holes: THREE.Vector3[][], normal: THREE.Vector3): number[] {
    const result: number[] = [];
    if (outline.length < 3) return result;
    
    // Simple fan triangulation for outer loop
    for (let i = 1; i < outline.length - 1; i++) {
      const a = outline[0], b = outline[i], c = outline[i + 1];
      const edge1 = b.clone().sub(a);
      const edge2 = c.clone().sub(a);
      const cross = new THREE.Vector3().crossVectors(edge1, edge2);
      
      if (cross.dot(normal) > 0) {
        result.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      } else {
        result.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
      }
    }
    
    return result;
  }

  const highlightGeo = useMemo(() => {
    if (!hovered) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(hovered.vertices, 3));
    geo.computeVertexNormals();
    return geo;
  }, [hovered]);

  const arrowRotation = useMemo((): [number, number, number] => {
    if (!hovered || hovered.normal.lengthSq() < 0.001) return [0, 0, 0];
    const up = new THREE.Vector3(0, 1, 0);
    const n = hovered.normal.clone().normalize();
    if (n.dot(up) < -0.999) return [Math.PI, 0, 0];
    const q = new THREE.Quaternion().setFromUnitVectors(up, n);
    const e = new THREE.Euler().setFromQuaternion(q);
    return [e.x, e.y, e.z];
  }, [hovered]);

  return (
    <>
      {highlightGeo && !dragging && (
        <mesh geometry={highlightGeo} renderOrder={999}>
          <meshBasicMaterial color="#f87171" transparent opacity={0.4} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {hovered && !dragging && hovered.normal.lengthSq() > 0.001 && (
        <mesh
          position={[
            hovered.center.x + hovered.normal.x * 0.35,
            hovered.center.y + hovered.normal.y * 0.35,
            hovered.center.z + hovered.normal.z * 0.35,
          ]}
          rotation={arrowRotation}
          renderOrder={999}
        >
          <coneGeometry args={[0.06, 0.2, 8]} />
          <meshBasicMaterial color="#f87171" depthTest={false} />
        </mesh>
      )}
      {previewGeo && (
        <mesh geometry={previewGeo} renderOrder={998}>
          <meshStandardMaterial color="#f87171" transparent opacity={0.6} side={THREE.DoubleSide} />
        </mesh>
      )}

      {dragging && activeFace && delta > 0.001 && (
        <Html
          position={[
            activeFace.center.x - activeFace.normal.x * delta / 2,
            activeFace.center.y - activeFace.normal.y * delta / 2 + 0.3,
            activeFace.center.z - activeFace.normal.z * delta / 2,
          ]}
          center
        >
          <div className="bg-red-500 text-white text-sm font-bold px-3 py-1 rounded-lg shadow-lg whitespace-nowrap">
            ▼ {delta.toFixed(3)} m
          </div>
        </Html>
      )}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-none">
          {dragging
            ? `Push: ${delta.toFixed(3)}m — release to cut`
            : hovered
              ? 'Click + drag to push face inward'
              : 'Hover a face to push'}
        </div>
      </Html>
    </>
  );
}

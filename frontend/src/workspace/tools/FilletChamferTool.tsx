'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { detectEdges, applyChamferToEdge, applyFilletToEdge, objectToCSG, getInFacePerp } from '@/engine/edgeOps';
import type { CSGObject, ObjectType } from '@/types';
import type { Edge } from '@/engine/edgeOps';

type Mode = 'fillet' | 'chamfer';

interface HoveredEdge {
  objectId: string;
  edgeIndex: number;
  midpoint: THREE.Vector3;
}

export function FilletChamferTool({ mode = 'fillet' }: { mode?: Mode }) {
  const { camera, gl } = useThree();
  const objects = useEditorStore((s) => s.scene.objects);
  const addObject = useEditorStore((s) => s.addObject);
  const deleteObject = useEditorStore((s) => s.deleteObject);
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2(-999, -999));

  // Persist radius per mode in localStorage
  const getStoredRadius = () => {
    const key = `roomcraft_${mode}_radius`;
    const stored = localStorage.getItem(key);
    return stored ? parseFloat(stored) : 0.02;
  };

  const [radius, setRadius] = useState(getStoredRadius());
  const [hoveredEdge, setHoveredEdge] = useState<HoveredEdge | null>(null);
  const [previewGeo, setPreviewGeo] = useState<THREE.BufferGeometry | null>(null);
  const [debugArrows, setDebugArrows] = useState<{ start: THREE.Vector3; dir: THREE.Vector3; color: string }[]>([]);
  const [showInput, setShowInput] = useState(false);
  const [inputValue, setInputValue] = useState(getStoredRadius().toString());
  
  // Cache both the CSG representation and the detected edges
  const edgeCacheRef = useRef<Map<string, { csg: CSGObject; edges: Edge[] }>>(new Map());

  // Save radius to localStorage whenever it changes
  useEffect(() => {
    const key = `roomcraft_${mode}_radius`;
    localStorage.setItem(key, radius.toString());
  }, [radius, mode]);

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

  // Rebuild edge cache when objects change — only recompute entries that are new or changed
  useEffect(() => {
    const cache = edgeCacheRef.current;
    const currentIds = new Set(objects.map(o => o.id));

    // Remove stale entries
    for (const id of cache.keys()) {
      if (!currentIds.has(id)) cache.delete(id);
    }

    // Add missing entries
    for (const obj of objects) {
      if (cache.has(obj.id)) continue;
      
      // Skip non-solid objects
      if (obj.type === 'wall' || obj.type === 'floor' || obj.type === 'furniture' || 
          obj.type === 'door' || obj.type === 'window' || obj.type === 'sliding-door') {
        continue;
      }
      
      // Skip flat profiles (not extruded)
      if (obj.type === 'profile' && obj.extrudeHeight <= 0) {
        continue;
      }
      
      const csg = obj.type === 'csg' ? obj as CSGObject : objectToCSG(obj as ObjectType);
      if (!csg) {
        console.warn('Failed to convert object to CSG:', obj.name, 'type:', obj.type);
        continue;
      }
      const edges = detectEdges(csg);
      if (edges.length === 0) {
        console.warn('No edges detected for object:', obj.name);
      } else {
        console.log('Cached edges for', obj.name, ':', edges.length, 'edges');
      }
      cache.set(obj.id, { csg, edges });
    }
  }, [objects]);

  // Find nearest edge on hover
  useFrame(() => {
    raycaster.current.setFromCamera(pointer.current, camera);

    let bestEdge: HoveredEdge | null = null;
    let minDist = 0.3;

    for (const obj of objects) {
      const cacheEntry = edgeCacheRef.current.get(obj.id);
      if (!cacheEntry) continue;
      const { edges } = cacheEntry;
      if (!edges || edges.length === 0) continue;

      // Check ray distance to each edge
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        const midpoint = edge.v0.clone().add(edge.v1).multiplyScalar(0.5);
        const dist = raycaster.current.ray.distanceToPoint(midpoint);
        
        if (dist < minDist) {
          minDist = dist;
          bestEdge = { objectId: obj.id, edgeIndex: i, midpoint: new THREE.Vector3(midpoint.x, midpoint.y, midpoint.z) };
        }
      }
    }

    // Only update if changed
    if (!bestEdge && hoveredEdge) {
      setHoveredEdge(null);
    } else if (bestEdge && (!hoveredEdge || hoveredEdge.objectId !== bestEdge.objectId || hoveredEdge.edgeIndex !== bestEdge.edgeIndex)) {
      setHoveredEdge({
        objectId: bestEdge.objectId,
        edgeIndex: bestEdge.edgeIndex,
        midpoint: new THREE.Vector3(...bestEdge.midpoint)
      });
    }
  });

  // Apply fillet or chamfer to the chosen edge
  const applyToEdge = useCallback((objectId: string, edgeIndex: number) => {
    console.log('applyToEdge called:', { objectId, edgeIndex, mode, radius });
    
    const obj = objects.find(o => o.id === objectId);
    if (!obj) {
      console.error('Object not found:', objectId);
      return;
    }

    const cacheEntry = edgeCacheRef.current.get(objectId);
    if (!cacheEntry) {
      console.error('Cache entry not found for object:', objectId);
      return;
    }

    const { csg, edges } = cacheEntry;

    if (edgeIndex >= edges.length) {
      console.error('Edge not found:', { edgeIndex, totalEdges: edges.length });
      return;
    }

    const edge = edges[edgeIndex];
    console.log('Applying operation to edge:', edge);
    
    try {
      const newObj = mode === 'fillet'
        ? applyFilletToEdge(csg, edge, radius, 6)
        : applyChamferToEdge(csg, edge, radius);

      if (newObj.id === csg.id) {
        console.error('Operation returned same object - failed');
        return;
      }

      console.log('Operation successful, updating scene');
      deleteObject(objectId);
      addObject(newObj);
    } catch (error) {
      console.error('Operation threw error:', error);
    }
  }, [objects, mode, radius, addObject, deleteObject]);

  // Click to apply
  useEffect(() => {
    const canvas = gl.domElement;
    function onDown(e: PointerEvent) {
      if (e.button !== 0 || !hoveredEdge) return;
      applyToEdge(hoveredEdge.objectId, hoveredEdge.edgeIndex);
    }
    canvas.addEventListener('pointerdown', onDown);
    return () => canvas.removeEventListener('pointerdown', onDown);
  }, [gl, hoveredEdge, applyToEdge]);

  // Scroll to adjust radius
  useEffect(() => {
    const canvas = gl.domElement;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      setRadius(r => Math.max(0.01, Math.min(0.5, r + (e.deltaY > 0 ? -0.01 : 0.01))));
    }
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [gl]);

  // Keyboard controls for radius adjustment (laptop-friendly)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setRadius(r => Math.min(0.5, r + 0.01));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setRadius(r => Math.max(0.01, r - 0.01));
      } else if (e.key === '[') {
        e.preventDefault();
        setRadius(r => Math.max(0.01, r - 0.001));
      } else if (e.key === ']') {
        e.preventDefault();
        setRadius(r => Math.min(0.5, r + 0.001));
      } else if (e.key === 'Enter' && !showInput) {
        e.preventDefault();
        setShowInput(true);
        setInputValue(radius.toFixed(3));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [radius, showInput]);

  // Generate preview geometry when hovering
  useEffect(() => {
    let isMounted = true;
    let geo: THREE.BufferGeometry | null = null;

    if (!hoveredEdge) {
      Promise.resolve().then(() => {
        if (isMounted) setPreviewGeo(null);
      });
      return;
    }

    const cacheEntry = edgeCacheRef.current.get(hoveredEdge.objectId);
    if (!cacheEntry) {
      Promise.resolve().then(() => {
        if (isMounted) setPreviewGeo(null);
      });
      return;
    }

    const { csg, edges } = cacheEntry;
    if (hoveredEdge.edgeIndex >= edges.length) {
      Promise.resolve().then(() => {
        if (isMounted) setPreviewGeo(null);
      });
      return;
    }

    const edge = edges[hoveredEdge.edgeIndex];
    const n0 = new THREE.Vector3(...edge.face0.normal).normalize();
    const n1 = new THREE.Vector3(...edge.face1.normal).normalize();
    
    // Get mathematically correct in-face perpendiculars using winding order
    if (edge.triIndices0.length === 0 || edge.triIndices1.length === 0) {
      Promise.resolve().then(() => {
        if (isMounted) setPreviewGeo(null);
      });
      return;
    }
    const perp0 = getInFacePerp(csg.vertices, edge.triIndices0[0], n0, edge.v0, edge.v1);
    const perp1 = getInFacePerp(csg.vertices, edge.triIndices1[0], n1, edge.v0, edge.v1);

    // Check if convex edge
    const avgNormal = n0.clone().add(n1).normalize();
    const bisector = perp0.clone().add(perp1).normalize();
    const isConvex = bisector.dot(avgNormal) > 0;
    const sign = isConvex ? -1 : 1;

    // Create debug arrows for fillet mode
    if (mode === 'fillet') {
      const edgeMid = edge.v0.clone().add(edge.v1).multiplyScalar(0.5);
      const arrows = [
        { start: edgeMid, dir: perp0.clone().multiplyScalar(0.3), color: '#ff0000' }, // Red: perp0
        { start: edgeMid, dir: perp1.clone().multiplyScalar(0.3), color: '#00ff00' }, // Green: perp1
        { start: edgeMid, dir: perp0.clone().add(perp1).normalize().multiplyScalar(sign * 0.3), color: '#0000ff' }, // Blue: bisector with sign
      ];
      setDebugArrows(arrows);
    } else {
      setDebugArrows([]);
    }

    // Build preview showing both faces
    const positions: number[] = [];
    const a0 = edge.v0.clone();
    const a1 = edge.v1.clone();
    const b0 = edge.v0.clone().addScaledVector(perp0, sign * radius);
    const b1 = edge.v1.clone().addScaledVector(perp0, sign * radius);
    const c0 = edge.v0.clone().addScaledVector(perp1, sign * radius);
    const c1 = edge.v1.clone().addScaledVector(perp1, sign * radius);
    
    // Face 1 preview
    positions.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, b1.x, b1.y, b1.z);
    positions.push(a0.x, a0.y, a0.z, b1.x, b1.y, b1.z, b0.x, b0.y, b0.z);
    
    // Face 2 preview
    positions.push(a0.x, a0.y, a0.z, c0.x, c0.y, c0.z, c1.x, c1.y, c1.z);
    positions.push(a0.x, a0.y, a0.z, c1.x, c1.y, c1.z, a1.x, a1.y, a1.z);
    
    // Connecting face (chamfer/fillet surface preview)
    positions.push(b0.x, b0.y, b0.z, b1.x, b1.y, b1.z, c1.x, c1.y, c1.z);
    positions.push(b0.x, b0.y, b0.z, c1.x, c1.y, c1.z, c0.x, c0.y, c0.z);
    
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    
    const finalGeo = geo;
    Promise.resolve().then(() => {
      if (isMounted) setPreviewGeo(finalGeo);
    });

    return () => {
      isMounted = false;
      if (geo) geo.dispose();
      setDebugArrows([]);
    };
  }, [hoveredEdge, radius, mode]);

  return (
    <>
      {/* Preview of cutting area */}
      {previewGeo && (
        <mesh geometry={previewGeo} renderOrder={998}>
          <meshStandardMaterial 
            color={mode === 'fillet' ? '#22c55e' : '#f59e0b'} 
            transparent 
            opacity={0.4} 
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
      )}

      {/* Debug arrows showing perpendicular directions */}
      {debugArrows.map((arrow, i) => {
        const end = arrow.start.clone().add(arrow.dir);
        const direction = arrow.dir.clone().normalize();
        const length = arrow.dir.length();
        return (
          <group key={i}>
            <arrowHelper args={[direction, arrow.start, length, arrow.color, length * 0.2, length * 0.15]} />
          </group>
        );
      })}

      {/* Edge highlight */}
      {hoveredEdge && (
        <mesh position={[hoveredEdge.midpoint.x, hoveredEdge.midpoint.y, hoveredEdge.midpoint.z]} renderOrder={999}>
          <sphereGeometry args={[0.08, 12, 12]} />
          <meshBasicMaterial color={mode === 'fillet' ? '#22c55e' : '#f59e0b'} depthTest={false} transparent opacity={0.8} />
        </mesh>
      )}

      <Html center position={[0, 4, 0]}>
        <div className="bg-black/80 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap pointer-events-auto">
          {showInput ? (
            <div className="flex items-center gap-2">
              <span>{mode === 'fillet' ? 'Fillet' : 'Chamfer'} radius:</span>
              <input
                type="number"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const val = parseFloat(inputValue);
                    if (!isNaN(val) && val >= 0.01 && val <= 0.5) {
                      setRadius(val);
                    }
                    setShowInput(false);
                  } else if (e.key === 'Escape') {
                    setShowInput(false);
                  }
                }}
                onBlur={() => setShowInput(false)}
                autoFocus
                className="w-20 px-2 py-1 bg-gray-700 text-white rounded border border-gray-500 focus:outline-none focus:border-blue-500"
                step="0.001"
                min="0.01"
                max="0.5"
              />
              <span>m</span>
              <button
                onClick={() => setShowInput(false)}
                className="px-2 py-1 bg-gray-600 hover:bg-gray-500 rounded text-xs"
              >
                ✓
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span>
                {mode === 'fillet' ? 'Fillet' : 'Chamfer'}: r={radius.toFixed(3)}m — Click edge to apply. +/- to adjust ([ ] for fine).
              </span>
              <button
                onClick={() => {
                  setShowInput(true);
                  setInputValue(radius.toFixed(3));
                }}
                className="px-2 py-1 bg-blue-600 hover:bg-blue-500 rounded text-xs font-bold"
              >
                Edit
              </button>
            </div>
          )}
        </div>
      </Html>
    </>
  );
}

/**
 * useSnap — React hook bridging the unified snap engine to drawing/editing tools.
 *
 * Replaces the pattern of each tool doing its own raycasting + snap logic.
 * Returns a stable `getSnap(nativeEvent)` callback that:
 *   1. Raycasts to find cursor world position on the active plane
 *   2. Calls the pure snap solver
 *   3. Returns a SnapResult ready for tool consumption
 *
 * Usage:
 *   const getSnap = useSnap();
 *   const result = getSnap(e.nativeEvent);
 *   if (result) { // use result.world, result.uv, result.type }
 */
'use client';

import { useRef, useCallback } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { useWorkPlaneStore } from '@/store/workPlaneStore';
import { worldToUV } from '@/engine/sketchPlane';
import { snap, type SnapResult, SnapType } from '@/engine/snapping';

const DEFAULT_RADIUS = 0.45;
const _raycaster = new THREE.Raycaster();

export function useSnap(excludeIds?: string[]) {
  const { camera, gl, scene } = useThree();
  const snapEnabled = useEditorStore((s) => s.scene.settings.snapEnabled);
  const objects = useEditorStore((s) => s.scene.objects);

  // Stable refs
  const snapEnabledRef = useRef(snapEnabled);
  const objectsRef = useRef(objects);
  const excludeIdsRef = useRef(excludeIds);

  snapEnabledRef.current = snapEnabled;
  objectsRef.current = objects;
  excludeIdsRef.current = excludeIds;

  const getSnap = useCallback(
    (nativeEvent: PointerEvent): SnapResult | null => {
      const rect = gl.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
        -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1,
      );

      _raycaster.setFromCamera(mouse, camera);

      // Get the active sketch plane (with offset applied) from workPlaneStore
      const plane = useWorkPlaneStore.getState().sketchPlane;
      const threePlane = useWorkPlaneStore.getState().threePlane;

      const hitPt = new THREE.Vector3();
      if (!_raycaster.ray.intersectPlane(threePlane, hitPt)) return null;

      const cursorWorld: [number, number, number] = [hitPt.x, hitPt.y, hitPt.z];

      if (!snapEnabledRef.current) {
        // No snapping — just return the plane hit
        const uv = worldToUV(cursorWorld, plane);
        return { world: cursorWorld, uv, type: SnapType.None, distance: 0, label: '' };
      }

      return snap({
        cursorWorld,
        plane,
        objects: objectsRef.current,
        radius: DEFAULT_RADIUS,
        excludeIds: excludeIdsRef.current,
      });
    },
    [camera, gl],
  );

  return getSnap;
}

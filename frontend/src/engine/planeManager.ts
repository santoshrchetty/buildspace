/**
 * @deprecated This module is superseded by sketchPlane.ts.
 * All consumers have been migrated. Use planeFromType/worldToUV/uvToWorld instead.
 * Kept temporarily for reference — safe to delete.
 */
import * as THREE from 'three';
import type { PlaneType } from '@/store/planeStore';
import { planeUVToWorld, worldToPlaneUV, projectWorldToPlane, planeAxisValue } from '@/utils/plane';

function makePlane(type: PlaneType, offset: number): THREE.Plane {
  if (type === 'xy') return new THREE.Plane(new THREE.Vector3(0, 1, 0), -offset);
  if (type === 'xz') return new THREE.Plane(new THREE.Vector3(0, 0, 1), -offset);
  return new THREE.Plane(new THREE.Vector3(1, 0, 0), -offset);
}

export function createDrawingPlane(type: PlaneType, offset: number): THREE.Plane {
  return makePlane(type, offset);
}

export function getPlaneNormal(type: PlaneType): [number, number, number] {
  if (type === 'xy') return [0, 1, 0];
  if (type === 'xz') return [0, 0, 1];
  return [1, 0, 0];
}

export function worldToPlanePoint(world: [number, number, number], type: PlaneType): [number, number] {
  return worldToPlaneUV(world, type);
}

export function planePointToWorld(point: [number, number], type: PlaneType, offset: number): [number, number, number] {
  return planeUVToWorld(point, type, offset);
}

export function projectPointToPlane(world: [number, number, number], type: PlaneType, offset: number): [number, number, number] {
  return projectWorldToPlane(world, type, offset);
}

export function isPointOnPlane(world: [number, number, number], type: PlaneType, offset: number, tolerance = 1e-3): boolean {
  return Math.abs(planeAxisValue(world, type) - offset) <= tolerance;
}

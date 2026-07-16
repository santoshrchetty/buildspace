/**
 * WorkPlane Store — the single source of truth for the active editing plane.
 *
 * Architecture:
 *   - A WorkPlane is a full 3D coordinate frame (origin + 3 axes).
 *   - The active work plane determines how mouse input maps to world coordinates.
 *   - Presets (Ground, Front, Side) replace the old PlaneType enum.
 *   - Arbitrary planes (rotated, offset, face-aligned) are first-class citizens.
 *   - Drawing tools consume the WorkPlane transform; they never special-case plane types.
 *
 * The SketchPlane interface (origin/normal/xAxis/yAxis) is the serializable form.
 * WorkPlane adds an ID, label, and convenience methods.
 */
import { create } from 'zustand';
import * as THREE from 'three';
import { invalidateSceneTree } from '@/engine/quadTree';
import type { SketchPlane } from '@/types';

// ─── Presets ──────────────────────────────────────────────────────────────────

export type PresetId = 'ground' | 'front' | 'side';

const PRESETS: Record<PresetId, SketchPlane> = {
  ground: Object.freeze({ origin: [0, 0, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] }) as SketchPlane,
  front:  Object.freeze({ origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0], yAxis: [0, 1, 0] }) as SketchPlane,
  side:   Object.freeze({ origin: [0, 0, 0], normal: [1, 0, 0], xAxis: [0, 0, 1], yAxis: [0, 1, 0] }) as SketchPlane,
};

// ─── WorkPlane ────────────────────────────────────────────────────────────────

export interface WorkPlane extends SketchPlane {
  id: string;
  label: string;
}

export interface WorkPlaneState {
  /** The currently active work plane. */
  active: WorkPlane;
  /** Offset along the plane normal (shifts origin). */
  offset: number;
  /** THREE.Plane for raycasting (derived). */
  threePlane: THREE.Plane;
  /** Convenience: the SketchPlane with offset applied. */
  sketchPlane: SketchPlane;

  // ─── Actions ──────────────────────────────────────────────────────────────
  /** Set active plane to a preset. */
  setPreset: (preset: PresetId, offset?: number) => void;
  /** Set an arbitrary work plane. */
  setWorkPlane: (plane: WorkPlane, offset?: number) => void;
  /** Adjust offset along current plane normal. */
  setOffset: (offset: number) => void;
  /** Translate the work plane origin. */
  translate: (delta: [number, number, number]) => void;
  /** Rotate the work plane around its normal by angle (radians). */
  rotateAroundNormal: (angle: number) => void;
}

function makeThreePlane(plane: SketchPlane, offset: number): THREE.Plane {
  const n = new THREE.Vector3(plane.normal[0], plane.normal[1], plane.normal[2]);
  const o = new THREE.Vector3(plane.origin[0], plane.origin[1], plane.origin[2])
    .addScaledVector(n, offset);
  return new THREE.Plane(n, -o.dot(n));
}

function applyOffset(plane: SketchPlane, offset: number): SketchPlane {
  if (offset === 0) return plane;
  return {
    origin: [
      plane.origin[0] + plane.normal[0] * offset,
      plane.origin[1] + plane.normal[1] * offset,
      plane.origin[2] + plane.normal[2] * offset,
    ],
    normal: plane.normal,
    xAxis: plane.xAxis,
    yAxis: plane.yAxis,
  };
}

function presetToWorkPlane(id: PresetId): WorkPlane {
  const labels: Record<PresetId, string> = { ground: 'Ground', front: 'Front', side: 'Side' };
  return { ...PRESETS[id], id, label: labels[id] };
}

export const useWorkPlaneStore = create<WorkPlaneState>((set) => {
  const initial = presetToWorkPlane('ground');
  return {
    active: initial,
    offset: 0,
    threePlane: makeThreePlane(initial, 0),
    sketchPlane: initial,

    setPreset: (preset, offset) =>
      set((s) => {
        const o = offset ?? s.offset;
        const wp = presetToWorkPlane(preset);
        const sp = applyOffset(wp, o);
        invalidateSceneTree();
        return { active: wp, offset: o, threePlane: makeThreePlane(wp, o), sketchPlane: sp };
      }),

    setWorkPlane: (plane, offset) =>
      set((s) => {
        const o = offset ?? s.offset;
        const sp = applyOffset(plane, o);
        invalidateSceneTree();
        return { active: plane, offset: o, threePlane: makeThreePlane(plane, o), sketchPlane: sp };
      }),

    setOffset: (offset) =>
      set((s) => {
        const sp = applyOffset(s.active, offset);
        invalidateSceneTree();
        return { offset, threePlane: makeThreePlane(s.active, offset), sketchPlane: sp };
      }),

    translate: (delta) =>
      set((s) => {
        const newOrigin: [number, number, number] = [
          s.active.origin[0] + delta[0],
          s.active.origin[1] + delta[1],
          s.active.origin[2] + delta[2],
        ];
        const wp: WorkPlane = { ...s.active, origin: newOrigin };
        const sp = applyOffset(wp, s.offset);
        invalidateSceneTree();
        return { active: wp, threePlane: makeThreePlane(wp, s.offset), sketchPlane: sp };
      }),

    rotateAroundNormal: (angle) =>
      set((s) => {
        const n = new THREE.Vector3(...s.active.normal);
        const rotQ = new THREE.Quaternion().setFromAxisAngle(n, angle);
        const newX = new THREE.Vector3(...s.active.xAxis).applyQuaternion(rotQ);
        const newY = new THREE.Vector3(...s.active.yAxis).applyQuaternion(rotQ);
        const wp: WorkPlane = {
          ...s.active,
          xAxis: [newX.x, newX.y, newX.z],
          yAxis: [newY.x, newY.y, newY.z],
        };
        const sp = applyOffset(wp, s.offset);
        invalidateSceneTree();
        return { active: wp, threePlane: makeThreePlane(wp, s.offset), sketchPlane: sp };
      }),
  };
});

// ─── Utility: build WorkPlane from a face/surface ─────────────────────────────

export function workPlaneFromFace(
  origin: [number, number, number],
  normal: [number, number, number],
  id = 'face',
  label = 'Face',
): WorkPlane {
  const n = new THREE.Vector3(...normal).normalize();
  // Build orthonormal basis
  let ref = Math.abs(n.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const xAxis = new THREE.Vector3().crossVectors(ref, n).normalize();
  const yAxis = new THREE.Vector3().crossVectors(n, xAxis).normalize();
  return {
    id, label, origin,
    normal: [n.x, n.y, n.z],
    xAxis: [xAxis.x, xAxis.y, xAxis.z],
    yAxis: [yAxis.x, yAxis.y, yAxis.z],
  };
}

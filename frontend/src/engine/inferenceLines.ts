/**
 * Inference lines — axis-aligned guide lines that appear when the cursor
 * aligns with an existing scene vertex (like SketchUp's colored dotted guides).
 *
 * Detects alignment along the sketch plane's U axis, V axis, and 45° diagonals.
 * Labels are derived from the active SketchPlane — no hardcoded axis assumptions.
 */

import * as THREE from 'three';
import { usePlaneStore } from '@/store/planeStore';
import type { ObjectType, WallObject, ProfileObject, SketchPlane } from '@/types';
import { planeFromType, worldToUV, getPlaneAxisLabels, resolveWorldVertices } from './sketchPlane';

type Pt = [number, number];

export type InferenceAxis = 'u' | 'v' | 'diag1' | 'diag2';

export interface InferenceLine {
  from: Pt;
  to: Pt;
  axis: InferenceAxis;
  axisLabel: string;
  snappedCursor: Pt;
}

const ALIGN_THRESHOLD_DEG = 5;
const ALIGN_SIN = Math.sin((ALIGN_THRESHOLD_DEG * Math.PI) / 180);
const ALIGN_COS = Math.cos((ALIGN_THRESHOLD_DEG * Math.PI) / 180);
const LINE_EXTENT = 30;
const PLANE_TOLERANCE = 1.0;

/**
 * Given the current cursor position (in plane UV) and all scene objects,
 * return any inference lines that should be shown.
 */
export function computeInferenceLines(
  cursor: Pt,
  objects: ObjectType[],
  fromPoint: Pt | null
): InferenceLine[] {
  const { planeType, offset } = usePlaneStore.getState();
  const plane = planeFromType(planeType, offset);
  const labels = getPlaneAxisLabels(plane);

  const vertices = collectVerticesUV(objects, plane);
  const lines: InferenceLine[] = [];

  const checkPoints = fromPoint ? [fromPoint, ...vertices] : vertices;
  const seen = new Set<string>();
  const unique: Pt[] = [];
  for (const p of checkPoints) {
    const k = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    if (!seen.has(k)) { seen.add(k); unique.push(p); }
  }

  for (const ref of unique) {
    const du = cursor[0] - ref[0];
    const dv = cursor[1] - ref[1];
    const len = Math.sqrt(du * du + dv * dv);
    if (len < 0.05) continue;

    const nu = du / len;
    const nv = dv / len;

    // U-axis alignment (cursor nearly level with ref along V)
    if (Math.abs(nv) < ALIGN_SIN) {
      const snapped: Pt = [cursor[0], ref[1]];
      lines.push({
        from: [ref[0] - LINE_EXTENT, ref[1]],
        to: [ref[0] + LINE_EXTENT, ref[1]],
        axis: 'u',
        axisLabel: `Along ${labels.u}`,
        snappedCursor: snapped,
      });
    }

    // V-axis alignment (cursor nearly directly above/below ref along U)
    if (Math.abs(nu) < ALIGN_SIN) {
      const snapped: Pt = [ref[0], cursor[1]];
      lines.push({
        from: [ref[0], ref[1] - LINE_EXTENT],
        to: [ref[0], ref[1] + LINE_EXTENT],
        axis: 'v',
        axisLabel: `Along ${labels.v}`,
        snappedCursor: snapped,
      });
    }

    // 45° diagonal (+u+v)
    const dot45a = Math.abs(nu * 0.7071 + nv * 0.7071);
    if (dot45a > ALIGN_COS) {
      const t = (du + dv) / 2;
      const snapped: Pt = [ref[0] + t, ref[1] + t];
      lines.push({
        from: [ref[0] - LINE_EXTENT * 0.7071, ref[1] - LINE_EXTENT * 0.7071],
        to: [ref[0] + LINE_EXTENT * 0.7071, ref[1] + LINE_EXTENT * 0.7071],
        axis: 'diag1',
        axisLabel: '45°',
        snappedCursor: snapped,
      });
    }

    // 45° diagonal (+u-v)
    const dot45b = Math.abs(nu * 0.7071 - nv * 0.7071);
    if (dot45b > ALIGN_COS) {
      const t = (du - dv) / 2;
      const snapped: Pt = [ref[0] + t, ref[1] - t];
      lines.push({
        from: [ref[0] - LINE_EXTENT * 0.7071, ref[1] + LINE_EXTENT * 0.7071],
        to: [ref[0] + LINE_EXTENT * 0.7071, ref[1] - LINE_EXTENT * 0.7071],
        axis: 'diag2',
        axisLabel: '45°',
        snappedCursor: snapped,
      });
    }
  }

  // Deduplicate by axis — keep only the closest reference per axis
  const byAxis = new Map<InferenceAxis, { line: InferenceLine; dist: number }>();
  for (const line of lines) {
    const d = Math.sqrt(
      (cursor[0] - line.snappedCursor[0]) ** 2 +
      (cursor[1] - line.snappedCursor[1]) ** 2
    );
    const existing = byAxis.get(line.axis);
    if (!existing || d < existing.dist) {
      byAxis.set(line.axis, { line, dist: d });
    }
  }

  return Array.from(byAxis.values()).map(v => v.line);
}

// ─── Vertex collection ────────────────────────────────────────────────────────

/** Collect all scene vertices projected to UV on the given sketch plane. */
function collectVerticesUV(objects: ObjectType[], plane: SketchPlane): Pt[] {
  const pts: Pt[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;

    if (obj.type === 'wall') {
      const w = obj as WallObject;
      const wA: [number, number, number] = [w.start[0], 0, w.start[1]];
      const wB: [number, number, number] = [w.end[0], 0, w.end[1]];
      if (distToPlane(wA, plane) < PLANE_TOLERANCE) pts.push(worldToUV(wA, plane));
      if (distToPlane(wB, plane) < PLANE_TOLERANCE) pts.push(worldToUV(wB, plane));
    } else if (obj.type === 'profile') {
      const p = obj as ProfileObject;
      const verts = resolveWorldVertices(p);
      if (!verts || verts.length < 1) continue;
      if (distToPlane(verts[0], plane) > PLANE_TOLERANCE) continue;
      for (const v of verts) pts.push(worldToUV(v, plane));
    }
  }

  return pts;
}

function distToPlane(world: [number, number, number], plane: SketchPlane): number {
  const dx = world[0] - plane.origin[0];
  const dy = world[1] - plane.origin[1];
  const dz = world[2] - plane.origin[2];
  return Math.abs(dx * plane.normal[0] + dy * plane.normal[1] + dz * plane.normal[2]);
}

import { EDITOR } from '@/constants';
import type { ObjectType, WallObject, ProfileObject, FloorObject } from '@/types';
import type { PlaneType } from '@/store/planeStore';
import { planeUVToWorld, worldToPlaneUV, projectWorldToPlane } from '@/utils/plane';
import { planeFromType } from '@/engine/sketchPlane';
// Inline stubs — inferenceEngine module was removed; snapManager is deprecated (see MIGRATION_PLAN.md)
function getInferenceLabel(type: string, isProjected: boolean): string {
  if (isProjected) return `${type} (projected)`;
  return type;
}
function buildProjectionGuide(
  actual: [number, number, number],
  projected: [number, number, number]
): { from: [number, number, number]; to: [number, number, number] } | undefined {
  if (actual[0] === projected[0] && actual[1] === projected[1] && actual[2] === projected[2]) return undefined;
  return { from: actual, to: projected };
}
import * as THREE from 'three';

// ─── Types ────────────────────────────────────────────────────────────────────

export type SnapTargetType =
  | 'selected-vertex'
  | 'vertex'
  | 'intersection'
  | 'midpoint'
  | 'edge'
  | 'face'
  | 'center'
  | 'surface'
  | 'plane'
  | 'grid';

export interface SnapTarget {
  point: [number, number, number];
  normal: [number, number, number];
  type: SnapTargetType;
  label: string;
  objectId?: string;
}

export interface SnapPreview {
  actualPoint: [number, number, number];
  projectedPoint: [number, number, number];
  target: SnapTarget;
  label: string;
  guideLine?: { from: [number, number, number]; to: [number, number, number] };
  uv: [number, number];
}

// ─── Mesh cache ───────────────────────────────────────────────────────────────

const raycaster = new THREE.Raycaster();
let _meshCache: THREE.Object3D[] | null = null;
let _meshCacheVersion = -1;

function getCachedMeshes(sceneRoot: THREE.Object3D, version: number): THREE.Object3D[] {
  if (_meshCache && _meshCacheVersion === version) return _meshCache;
  const meshes: THREE.Object3D[] = [];
  sceneRoot.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh || !c.visible) return;
    if (c.type === 'Line2' || c.type === 'LineSegments2') return;
    if (!mesh.geometry?.attributes?.position) return;
    meshes.push(c);
  });
  _meshCache = meshes;
  _meshCacheVersion = version;
  return meshes;
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export function findSnapTarget(
  nativeEvent: PointerEvent,
  camera: THREE.Camera,
  gl: { domElement: HTMLCanvasElement },
  sceneRoot: THREE.Object3D,
  objects: ObjectType[],
  planeType: PlaneType,
  offset: number,
  snapEnabled: boolean,
  selectedIds?: string[],
): SnapPreview | null {
  const rect = gl.domElement.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
    -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1,
  );

  raycaster.setFromCamera(mouse, camera);

  const sp = planeFromType(planeType, offset);
  const activePlane = new THREE.Plane(
    new THREE.Vector3(...sp.normal),
    -new THREE.Vector3(...sp.origin).dot(new THREE.Vector3(...sp.normal)),
  );
  const planeHitPt = new THREE.Vector3();
  const planeHit = raycaster.ray.intersectPlane(activePlane, planeHitPt) ? planeHitPt.clone() : null;

  const meshes = getCachedMeshes(sceneRoot, objects.length);
  const meshIntersects = raycaster.intersectObjects(meshes, false);
  const meshHit = meshIntersects.length > 0 ? meshIntersects[0] : null;

  const referencePoint = meshHit?.point.clone() ?? planeHit ?? null;
  if (!referencePoint) return null;

  const candidates = collectSnapCandidates(objects, selectedIds);
  const target = selectSnapTarget(referencePoint, meshHit, candidates, snapEnabled, planeType, offset, activePlane);

  const actualPoint: [number, number, number] = [...target.point];
  // projectedPoint = the snap target projected onto the active plane.
  // For points already on the plane this is identity; for off-plane surface hits
  // it gives the closest point on the drawing plane.
  const projectedPoint: [number, number, number] = [...projectWorldToPlane(target.point, planeType, offset)];
  // UV is derived from projectedPoint for tools that need 2D axis constraint math.
  const uv = worldToPlaneUV(projectedPoint, planeType);

  return {
    actualPoint,
    projectedPoint,
    target,
    label: getInferenceLabel(target.type, !pointsEqual(actualPoint, projectedPoint)),
    guideLine: buildProjectionGuide(actualPoint, projectedPoint),
    uv,
  };
}

// ─── Candidate collection ─────────────────────────────────────────────────────

interface CandidateEdge {
  a: THREE.Vector3;
  b: THREE.Vector3;
  objectId?: string;
}

interface SnapCandidates {
  selectedVertices: SnapTarget[];
  vertices: SnapTarget[];
  midpoints: SnapTarget[];
  edges: CandidateEdge[];
}

function collectSnapCandidates(objects: ObjectType[], selectedIds?: string[]): SnapCandidates {
  const selectedVertices: SnapTarget[] = [];
  const vertices: SnapTarget[] = [];
  const midpoints: SnapTarget[] = [];
  const edges: CandidateEdge[] = [];

  for (const obj of objects) {
    if (!obj.visible) continue;
    const worldPoints = getObjectWorldPoints(obj);
    if (worldPoints.length === 0) continue;
    const isSelected = selectedIds?.includes(obj.id) ?? false;
    const objectId = obj.id;

    for (let i = 0; i < worldPoints.length; i++) {
      const a = worldPoints[i];
      const t: SnapTarget = {
        point: vec3arr(a), normal: [0, 1, 0],
        type: isSelected ? 'selected-vertex' : 'vertex',
        label: isSelected ? 'Selected vertex' : 'Endpoint',
        objectId,
      };
      if (isSelected) selectedVertices.push(t);
      else vertices.push(t);

      if (i + 1 < worldPoints.length || (obj.type === 'profile' && (obj as ProfileObject).closed)) {
        const b = worldPoints[(i + 1) % worldPoints.length];
        edges.push({ a, b, objectId });
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        midpoints.push({ point: vec3arr(mid), normal: [0, 1, 0], type: 'midpoint', label: 'Midpoint', objectId });
      }
    }
  }

  return { selectedVertices, vertices, midpoints, edges };
}

// ─── Target selection — SketchUp-style plane-space snapping ───────────────────

const SNAP_DISTANCE = 0.3;

function selectSnapTarget(
  ref: THREE.Vector3,
  meshHit: THREE.Intersection<THREE.Object3D> | null,
  candidates: SnapCandidates,
  snapEnabled: boolean,
  planeType: PlaneType,
  offset: number,
  activePlane: THREE.Plane,
): SnapTarget {
  if (snapEnabled) {
    // Project cursor onto active plane — all distances measured here
    const projectedCursor = new THREE.Vector3();
    activePlane.projectPoint(ref, projectedCursor);

    // Vertices snap only if coplanar with the active plane — prevents cross-plane connections
    function vertexSnap(pt: [number, number, number]): number | null {
      const pos = new THREE.Vector3(...pt);
      if (Math.abs(activePlane.distanceToPoint(pos)) > 0.05) return null;
      const proj = new THREE.Vector3();
      activePlane.projectPoint(pos, proj);
      return proj.distanceTo(projectedCursor);
    }

    // Edges/midpoints must lie ON the active plane
    function planeSnap(pt: [number, number, number]): number | null {
      const pos = new THREE.Vector3(...pt);
      if (Math.abs(activePlane.distanceToPoint(pos)) > 0.01) return null;
      const proj = new THREE.Vector3();
      activePlane.projectPoint(pos, proj);
      return proj.distanceTo(projectedCursor);
    }

    let best: SnapTarget | null = null;
    let bestDist = SNAP_DISTANCE;

    // 1. Selected vertices (coplanar only)
    for (const c of candidates.selectedVertices) {
      const d = vertexSnap(c.point);
      if (d !== null && d < SNAP_DISTANCE && d < bestDist) { bestDist = d; best = c; }
    }
    if (best) return best;

    // 2. Vertices (coplanar only)
    bestDist = SNAP_DISTANCE;
    for (const c of candidates.vertices) {
      const d = vertexSnap(c.point);
      if (d !== null && d < bestDist) { bestDist = d; best = c; }
    }
    if (best) return best;

    // 3. Intersections
    const ix = findNearestIntersection(candidates.edges, projectedCursor, SNAP_DISTANCE, planeType, offset, activePlane);
    if (ix) return ix;

    // 4. Midpoints (must be coplanar)
    bestDist = SNAP_DISTANCE;
    for (const c of candidates.midpoints) {
      const d = planeSnap(c.point);
      if (d !== null && d < bestDist) { bestDist = d; best = c; }
    }
    if (best) return best;

    // 5. On-edge — edges must be coplanar
    bestDist = SNAP_DISTANCE;
    for (const edge of candidates.edges) {
      if (Math.abs(activePlane.distanceToPoint(edge.a)) > 0.01) continue;
      if (Math.abs(activePlane.distanceToPoint(edge.b)) > 0.01) continue;
      const seg = new THREE.Line3(edge.a, edge.b);
      const closest = new THREE.Vector3();
      seg.closestPointToPoint(projectedCursor, true, closest);
      const d = closest.distanceTo(projectedCursor);
      if (d < bestDist) {
        bestDist = d;
        best = { point: vec3arr(closest), normal: [0, 1, 0], type: 'edge', label: 'On edge', objectId: edge.objectId };
      }
    }
    if (best) return best;
  }

  // Surface hit fallback
  if (meshHit) {
    const normal = meshHit.face?.normal?.clone()
      .transformDirection(meshHit.object.matrixWorld).normalize() ?? new THREE.Vector3(0, 1, 0);
    const pt = meshHit.point.clone();
    if (snapEnabled) gridSnap(pt, planeType);
    return {
      point: vec3arr(pt), normal: [normal.x, normal.y, normal.z],
      type: 'surface', label: 'On surface',
      objectId: meshHit.object.userData?.objectId,
    };
  }

  // Plane/grid fallback
  const pt = ref.clone();
  if (snapEnabled) gridSnap(pt, planeType);
  const pn = planeFromType(planeType, offset).normal;
  return { point: vec3arr(pt), normal: [...pn], type: 'plane', label: 'On plane' };
}

// ─── Intersection snap ────────────────────────────────────────────────────────

function findNearestIntersection(
  edges: CandidateEdge[],
  projectedCursor: THREE.Vector3,
  maxDist: number,
  planeType: PlaneType,
  offset: number,
  activePlane: THREE.Plane,
): SnapTarget | null {
  const refUV = worldToPlaneUV([projectedCursor.x, projectedCursor.y, projectedCursor.z], planeType);

  // Only edges on the active plane
  const coplanarEdges = edges.filter(
    (e) => Math.abs(activePlane.distanceToPoint(e.a)) <= 0.01 && Math.abs(activePlane.distanceToPoint(e.b)) <= 0.01
  );

  // AABB pre-filter
  const nearEdges = coplanarEdges.filter((e) => {
    const au = worldToPlaneUV(vec3arr(e.a), planeType);
    const bu = worldToPlaneUV(vec3arr(e.b), planeType);
    return refUV[0] >= Math.min(au[0], bu[0]) - maxDist &&
      refUV[0] <= Math.max(au[0], bu[0]) + maxDist &&
      refUV[1] >= Math.min(au[1], bu[1]) - maxDist &&
      refUV[1] <= Math.max(au[1], bu[1]) + maxDist;
  });

  let best: SnapTarget | null = null;
  let bestDist = maxDist;

  for (let i = 0; i < nearEdges.length; i++) {
    const a1 = worldToPlaneUV(vec3arr(nearEdges[i].a), planeType);
    const b1 = worldToPlaneUV(vec3arr(nearEdges[i].b), planeType);
    for (let j = i + 1; j < nearEdges.length; j++) {
      const a2 = worldToPlaneUV(vec3arr(nearEdges[j].a), planeType);
      const b2 = worldToPlaneUV(vec3arr(nearEdges[j].b), planeType);
      const ix2d = segSegIntersect(a1, b1, a2, b2);
      if (!ix2d) continue;
      const worldPt = planeUVToWorld(ix2d, planeType, offset);
      const pt3 = new THREE.Vector3(...worldPt);
      const d = projectedCursor.distanceTo(pt3);
      if (d < bestDist) {
        bestDist = d;
        best = { point: worldPt, normal: [...planeFromType(planeType, offset).normal], type: 'intersection', label: 'Intersection' };
      }
    }
  }
  return best;
}

// ─── World point extraction ───────────────────────────────────────────────────

function getObjectWorldPoints(obj: ObjectType): THREE.Vector3[] {
  if (obj.type === 'wall') {
    const w = obj as WallObject;
    return [
      new THREE.Vector3(w.start[0], w.position[1] ?? 0, w.start[1]),
      new THREE.Vector3(w.end[0], w.position[1] ?? 0, w.end[1]),
    ];
  }
  if (obj.type === 'floor') {
    const f = obj as FloorObject;
    return f.points.map((p) => new THREE.Vector3(obj.position[0] + p[0], obj.position[1], obj.position[2] + p[1]));
  }
  if (obj.type === 'profile') {
    const p = obj as ProfileObject;

    // Authoritative: verticesWorld
    if (p.verticesWorld && p.verticesWorld.length >= 2) {
      return p.verticesWorld.map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2]));
    }

    // Legacy: points3d for open polylines
    const isOpen = !p.closed && p.shape === 'polygon' && p.extrudeHeight === 0;
    if (isOpen && p.points3d && p.points3d.length >= 2) {
      return p.points3d.map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2]));
    }

    // Circle with plane metadata
    if (p.shape === 'circle' && p.radius && p.plane) {
      const plane = p.plane;
      const segs = p.segments || 32;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) {
        const angle = (i / segs) * Math.PI * 2;
        const u = Math.cos(angle) * p.radius;
        const v = Math.sin(angle) * p.radius;
        pts.push(new THREE.Vector3(
          plane.origin[0] + u * plane.xAxis[0] + v * plane.yAxis[0],
          plane.origin[1] + u * plane.xAxis[1] + v * plane.yAxis[1],
          plane.origin[2] + u * plane.xAxis[2] + v * plane.yAxis[2],
        ));
      }
      return pts;
    }

    // Legacy fallback: reconstruct from local points
    if (!p.points?.length) return [];
    const rot = isOpen
      ? new THREE.Euler(...p.rotation)
      : new THREE.Euler(-Math.PI / 2 + p.rotation[0], p.rotation[1], p.rotation[2]);
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(...p.position),
      new THREE.Quaternion().setFromEuler(rot),
      new THREE.Vector3(...p.scale),
    );
    return p.points.map((pt) => {
      const local = isOpen ? new THREE.Vector3(pt[0], 0, pt[1]) : new THREE.Vector3(pt[0], -pt[1], 0);
      return local.applyMatrix4(mat);
    });
  }
  return [new THREE.Vector3(...obj.position)];
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function vec3arr(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

function gridSnap(pt: THREE.Vector3, planeType: PlaneType): void {
  const s = EDITOR.SNAP_INCREMENT;
  if (planeType === 'xy') { pt.x = Math.round(pt.x / s) * s; pt.z = Math.round(pt.z / s) * s; } // ground: snap X,Y(depth)
  else if (planeType === 'xz') { pt.x = Math.round(pt.x / s) * s; pt.y = Math.round(pt.y / s) * s; } // front: snap X,Z(up)
  else { pt.y = Math.round(pt.y / s) * s; pt.z = Math.round(pt.z / s) * s; } // side: snap Y(depth),Z(up)
}

function pointsEqual(a: [number, number, number], b: [number, number, number], tol = 1e-4): boolean {
  return Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol && Math.abs(a[2] - b[2]) < tol;
}

function segSegIntersect(
  a1: [number, number], a2: [number, number],
  b1: [number, number], b2: [number, number],
): [number, number] | null {
  const dx1 = a2[0] - a1[0], dy1 = a2[1] - a1[1];
  const dx2 = b2[0] - b1[0], dy2 = b2[1] - b1[1];
  const denom = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((b1[0] - a1[0]) * dy2 - (b1[1] - a1[1]) * dx2) / denom;
  const u = ((b1[0] - a1[0]) * dy1 - (b1[1] - a1[1]) * dx1) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a1[0] + dx1 * t, a1[1] + dy1 * t];
}

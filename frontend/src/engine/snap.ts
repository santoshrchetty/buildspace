import * as THREE from 'three';
import { EDITOR } from '@/constants';

export interface SnapResult {
  point: [number, number, number];
  normal: [number, number, number];
  type: 'surface' | 'corner' | 'edge' | 'grid';
}

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * Raycast into the scene and find the best snap point.
 * Priority: corner > edge > surface > grid
 */
export function getSnapPoint(
  nativeEvent: PointerEvent,
  camera: THREE.Camera,
  gl: { domElement: HTMLCanvasElement },
  sceneRoot: THREE.Object3D,
  snapEnabled: boolean,
  excludeIds?: string[]
): SnapResult {
  const rect = gl.domElement.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((nativeEvent.clientX - rect.left) / rect.width) * 2 - 1,
    -((nativeEvent.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(mouse, camera);

  // Collect meshes to test (exclude specified IDs)
  const meshes: THREE.Object3D[] = [];
  sceneRoot.traverse((child) => {
    if ((child as THREE.Mesh).isMesh && child.visible) {
      const id = child.userData?.objectId;
      if (!excludeIds || !excludeIds.includes(id)) {
        meshes.push(child);
      }
    }
  });

  // Raycast against scene objects
  const intersects = raycaster.intersectObjects(meshes, false);

  if (intersects.length > 0) {
    const hit = intersects[0];
    const point = hit.point;
    const normal = hit.face?.normal ?? new THREE.Vector3(0, 1, 0);

    // Transform normal to world space
    const worldNormal = normal.clone().transformDirection(hit.object.matrixWorld).normalize();

    // Try corner snap first
    const cornerSnap = snapToCorner(point, hit.object, snapEnabled);
    if (cornerSnap) return cornerSnap;

    // Try edge snap
    const edgeSnap = snapToEdge(point, hit.object, snapEnabled);
    if (edgeSnap) return edgeSnap;

    // Surface snap — place on the hit surface
    let snapped = point.clone();
    if (snapEnabled) {
      snapped = gridSnap(snapped);
    }

    return {
      point: [snapped.x, snapped.y, snapped.z],
      normal: [worldNormal.x, worldNormal.y, worldNormal.z],
      type: 'surface',
    };
  }

  // Fallback: ground plane
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, hit)) {
    if (snapEnabled) {
      hit.x = Math.round(hit.x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
      hit.z = Math.round(hit.z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT;
    }
    return {
      point: [hit.x, hit.y, hit.z],
      normal: [0, 1, 0],
      type: 'grid',
    };
  }

  return { point: [0, 0, 0], normal: [0, 1, 0], type: 'grid' };
}

/**
 * Snap to the nearest corner of the object's bounding box
 */
function snapToCorner(
  point: THREE.Vector3,
  object: THREE.Object3D,
  snapEnabled: boolean
): SnapResult | null {
  if (!snapEnabled) return null;

  const box = new THREE.Box3().setFromObject(object);
  const corners = getBoxCorners(box);
  const threshold = EDITOR.SNAP_INCREMENT * 2;

  let closest: THREE.Vector3 | null = null;
  let minDist = threshold;

  for (const corner of corners) {
    const dist = point.distanceTo(corner);
    if (dist < minDist) {
      minDist = dist;
      closest = corner;
    }
  }

  if (closest) {
    return {
      point: [closest.x, closest.y, closest.z],
      normal: [0, 1, 0],
      type: 'corner',
    };
  }
  return null;
}

/**
 * Snap to the nearest edge midpoint of the object's bounding box
 */
function snapToEdge(
  point: THREE.Vector3,
  object: THREE.Object3D,
  snapEnabled: boolean
): SnapResult | null {
  if (!snapEnabled) return null;

  const box = new THREE.Box3().setFromObject(object);
  const edges = getBoxEdgeMidpoints(box);
  const threshold = EDITOR.SNAP_INCREMENT * 1.5;

  let closest: THREE.Vector3 | null = null;
  let minDist = threshold;

  for (const edge of edges) {
    const dist = point.distanceTo(edge);
    if (dist < minDist) {
      minDist = dist;
      closest = edge;
    }
  }

  if (closest) {
    return {
      point: [closest.x, closest.y, closest.z],
      normal: [0, 1, 0],
      type: 'edge',
    };
  }
  return null;
}

function gridSnap(point: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(
    Math.round(point.x / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT,
    point.y,
    Math.round(point.z / EDITOR.SNAP_INCREMENT) * EDITOR.SNAP_INCREMENT
  );
}

function getBoxCorners(box: THREE.Box3): THREE.Vector3[] {
  const { min, max } = box;
  return [
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, max.z),
  ];
}

function getBoxEdgeMidpoints(box: THREE.Box3): THREE.Vector3[] {
  const { min, max } = box;
  const mid = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
  return [
    // Bottom edges
    new THREE.Vector3(mid.x, min.y, min.z),
    new THREE.Vector3(mid.x, min.y, max.z),
    new THREE.Vector3(min.x, min.y, mid.z),
    new THREE.Vector3(max.x, min.y, mid.z),
    // Top edges
    new THREE.Vector3(mid.x, max.y, min.z),
    new THREE.Vector3(mid.x, max.y, max.z),
    new THREE.Vector3(min.x, max.y, mid.z),
    new THREE.Vector3(max.x, max.y, mid.z),
    // Vertical edges
    new THREE.Vector3(min.x, mid.y, min.z),
    new THREE.Vector3(min.x, mid.y, max.z),
    new THREE.Vector3(max.x, mid.y, min.z),
    new THREE.Vector3(max.x, mid.y, max.z),
  ];
}

interface FaceWithNormal {
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

function getBoxFaceCentersWithNormals(box: THREE.Box3): FaceWithNormal[] {
  const { min, max } = box;
  const mid = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);
  return [
    { point: new THREE.Vector3(min.x, mid.y, mid.z), normal: new THREE.Vector3(-1, 0, 0) }, // -X
    { point: new THREE.Vector3(max.x, mid.y, mid.z), normal: new THREE.Vector3(1, 0, 0) },  // +X
    { point: new THREE.Vector3(mid.x, min.y, mid.z), normal: new THREE.Vector3(0, -1, 0) }, // -Y (bottom)
    { point: new THREE.Vector3(mid.x, max.y, mid.z), normal: new THREE.Vector3(0, 1, 0) },  // +Y (top)
    { point: new THREE.Vector3(mid.x, mid.y, min.z), normal: new THREE.Vector3(0, 0, -1) }, // -Z
    { point: new THREE.Vector3(mid.x, mid.y, max.z), normal: new THREE.Vector3(0, 0, 1) },  // +Z
  ];
}

/**
 * Compute the distance from the face center to the bounding box surface
 * along the face normal direction. Used to offset objects for flush alignment.
 */
export function getFaceDepth(anchor: AnchorPoint, object: THREE.Object3D): number {
  if (anchor.type !== 'face') return 0;
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  box.getSize(size);
  const normal = new THREE.Vector3(...anchor.normal);
  // Half-extent along the normal axis
  return Math.abs(normal.dot(size)) / 2;
}

export interface AnchorPoint {
  point: [number, number, number];
  normal: [number, number, number]; // outward normal (only meaningful for face type)
  type: 'corner' | 'edge' | 'face' | 'center';
}

/**
 * Get all possible anchor points for an object's bounding box.
 * Used to let the user pick where to "grab" the object from.
 */
export function getObjectAnchors(object: THREE.Object3D): AnchorPoint[] {
  const box = new THREE.Box3().setFromObject(object);
  const anchors: AnchorPoint[] = [];

  // Center
  const center = new THREE.Vector3();
  box.getCenter(center);
  anchors.push({ point: [center.x, center.y, center.z], normal: [0, 0, 0], type: 'center' });

  // Corners
  for (const c of getBoxCorners(box)) {
    anchors.push({ point: [c.x, c.y, c.z], normal: [0, 0, 0], type: 'corner' });
  }

  // Edge midpoints
  for (const e of getBoxEdgeMidpoints(box)) {
    anchors.push({ point: [e.x, e.y, e.z], normal: [0, 0, 0], type: 'edge' });
  }

  // Face centers with outward normals
  const faces = getBoxFaceCentersWithNormals(box);
  for (const f of faces) {
    anchors.push({ point: [f.point.x, f.point.y, f.point.z], normal: [f.normal.x, f.normal.y, f.normal.z], type: 'face' });
  }

  return anchors;
}

/**
 * Find the nearest anchor point to a given world-space hit point.
 */
export function findNearestAnchor(
  hitPoint: THREE.Vector3,
  object: THREE.Object3D
): AnchorPoint {
  const anchors = getObjectAnchors(object);
  let nearest = anchors[0];
  let minDist = Infinity;

  for (const anchor of anchors) {
    const dist = hitPoint.distanceTo(new THREE.Vector3(...anchor.point));
    if (dist < minDist) {
      minDist = dist;
      nearest = anchor;
    }
  }

  return nearest;
}

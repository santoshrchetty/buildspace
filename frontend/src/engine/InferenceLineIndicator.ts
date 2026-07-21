/**
 * InferenceLineIndicator: Renders dashed axis-colored lines from hover-remembered
 * points, visualizing active inference rays for inference × inference snapping.
 * One Line mesh per active ray, pooled and reused.
 */

import {
  Scene, Line, BufferGeometry, BufferAttribute,
  LineDashedMaterial, Vector3,
} from 'three';
import type { InferenceRay } from './inference';

const DASH_SIZE = 0.15;
const GAP_SIZE = 0.08;
const OVERSHOOT = 1.5; // world units past the cursor

const _toCursor = new Vector3();

function makeLine(scene: Scene): Line {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
  const mat = new LineDashedMaterial({ color: 0xffffff, dashSize: DASH_SIZE, gapSize: GAP_SIZE, depthTest: false });
  const line = new Line(geo, mat);
  line.renderOrder = 998;
  line.frustumCulled = false;
  line.visible = false;
  scene.add(line);
  return line;
}

export class InferenceLineIndicator {
  private pool: Line[] = [];

  constructor(private scene: Scene) {}

  /** Call every frame with current inference rays and current cursor world position. */
  update(rays: InferenceRay[], cursorWorld: Vector3 | null): void {
    while (this.pool.length < rays.length) {
      this.pool.push(makeLine(this.scene));
    }

    for (let i = 0; i < this.pool.length; i++) {
      const line = this.pool[i];
      if (i >= rays.length) { line.visible = false; continue; }

      const ray = rays[i];
      const pos = line.geometry.getAttribute('position') as BufferAttribute;
      const arr = pos.array as Float32Array;

      if (cursorWorld) {
        // Project cursor onto ray direction to find signed distance from origin
        _toCursor.subVectors(cursorWorld, ray.origin);
        const t = _toCursor.dot(ray.direction); // signed distance along ray
        // Line runs from origin to cursor + overshoot along ray
        const tEnd = t + OVERSHOOT;
        arr[0] = ray.origin.x;
        arr[1] = ray.origin.y;
        arr[2] = ray.origin.z;
        arr[3] = ray.origin.x + ray.direction.x * tEnd;
        arr[4] = ray.origin.y + ray.direction.y * tEnd;
        arr[5] = ray.origin.z + ray.direction.z * tEnd;
      } else {
        // No cursor yet — draw a short stub from origin
        arr[0] = ray.origin.x - ray.direction.x * 0.5;
        arr[1] = ray.origin.y - ray.direction.y * 0.5;
        arr[2] = ray.origin.z - ray.direction.z * 0.5;
        arr[3] = ray.origin.x + ray.direction.x * 0.5;
        arr[4] = ray.origin.y + ray.direction.y * 0.5;
        arr[5] = ray.origin.z + ray.direction.z * 0.5;
      }

      pos.needsUpdate = true;
      (line.material as LineDashedMaterial).color.setHex(ray.color);
      line.computeLineDistances();
      line.visible = true;
    }
  }

  hide(): void {
    for (const line of this.pool) line.visible = false;
  }

  dispose(): void {
    for (const line of this.pool) {
      this.scene.remove(line);
      line.geometry.dispose();
      (line.material as LineDashedMaterial).dispose();
    }
    this.pool.length = 0;
  }
}

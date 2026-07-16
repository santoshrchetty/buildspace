/**
 * SnapIndicator: SketchUp-style snap point highlight.
 * Shows a small colored circle at the snap target only when active.
 * Zero-allocation after construction.
 */

import { Scene, Mesh, RingGeometry, MeshBasicMaterial, DoubleSide, Vector3, Camera } from 'three';

const RING_INNER = 0.04;
const RING_OUTER = 0.09;
const SEGMENTS = 24;

export class SnapIndicator {
  private mesh: Mesh;
  private material: MeshBasicMaterial;

  constructor(private scene: Scene) {
    const geo = new RingGeometry(RING_INNER, RING_OUTER, SEGMENTS);
    this.material = new MeshBasicMaterial({ color: 0x22c55e, side: DoubleSide, depthTest: false });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.renderOrder = 999;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Show indicator at world position, facing camera, with given color. */
  show(position: Vector3, color: number, camera: Camera): void {
    this.mesh.position.copy(position);
    this.mesh.quaternion.copy(camera.quaternion); // always face camera
    this.material.color.setHex(color);
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

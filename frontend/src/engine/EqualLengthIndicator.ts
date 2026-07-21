/**
 * EqualLengthIndicator: Shows two small magenta squares at the endpoints
 * of the reference edge when equal-length inference is active.
 * Matches SketchUp's cyan/magenta endpoint markers for length inference.
 */

import { Scene, Mesh, PlaneGeometry, MeshBasicMaterial, DoubleSide, Vector3, Camera } from 'three';

const SIZE = 0.07;
const COLOR = 0xff00ff; // magenta — matches equal-length preview line

export class EqualLengthIndicator {
  private meshA: Mesh;
  private meshB: Mesh;
  private material: MeshBasicMaterial;

  constructor(private scene: Scene) {
    const geo = new PlaneGeometry(SIZE, SIZE);
    this.material = new MeshBasicMaterial({ color: COLOR, side: DoubleSide, depthTest: false });
    this.meshA = new Mesh(geo, this.material);
    this.meshB = new Mesh(geo, this.material);
    for (const m of [this.meshA, this.meshB]) {
      m.renderOrder = 999;
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
    }
  }

  show(posA: Vector3, posB: Vector3, camera: Camera): void {
    this.meshA.position.copy(posA);
    this.meshB.position.copy(posB);
    this.meshA.quaternion.copy(camera.quaternion);
    this.meshB.quaternion.copy(camera.quaternion);
    this.meshA.visible = true;
    this.meshB.visible = true;
  }

  hide(): void {
    this.meshA.visible = false;
    this.meshB.visible = false;
  }

  dispose(): void {
    for (const m of [this.meshA, this.meshB]) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.material.dispose();
  }
}

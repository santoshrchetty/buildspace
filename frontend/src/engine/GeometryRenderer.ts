/**
 * GeometryRenderer: Pooled buffer rendering for edges and faces.
 * No per-frame allocations — uses expandable typed arrays with draw range control.
 *
 * Integration: Call `sync()` from R3F's `useFrame` or an animation callback.
 * Only rebuilds GPU buffers when `markDirty()` has been called.
 */

import * as THREE from 'three';
import { TopologyGraph } from './TopologyGraph';

export class GeometryRenderer {
  private edgeSegments: THREE.LineSegments;
  private edgePositionsArray = new Float32Array(6000);

  private faceMesh: THREE.Mesh;
  private facePositionsArray = new Float32Array(9000);

  private dirty = true;

  /** The Three.js objects added to the scene. Exposed for disposal. */
  readonly sceneObjects: THREE.Object3D[];

  constructor(private scene: THREE.Scene, private graph: TopologyGraph) {
    // Edge rendering
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(this.edgePositionsArray, 3));
    edgeGeo.setDrawRange(0, 0);
    this.edgeSegments = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x000000 }));
    this.edgeSegments.frustumCulled = false;
    this.scene.add(this.edgeSegments);

    // Face rendering
    const faceGeo = new THREE.BufferGeometry();
    faceGeo.setAttribute('position', new THREE.BufferAttribute(this.facePositionsArray, 3));
    faceGeo.setDrawRange(0, 0);
    this.faceMesh = new THREE.Mesh(faceGeo, new THREE.MeshStandardMaterial({
      color: 0xeaeaea,
      roughness: 0.4,
      metalness: 0.1,
      side: THREE.DoubleSide,
      flatShading: true,
    }));
    this.faceMesh.frustumCulled = false;
    this.scene.add(this.faceMesh);

    this.sceneObjects = [this.edgeSegments, this.faceMesh];
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public sync(): void {
    if (!this.dirty) return;
    this.dirty = false;

    // --- Edges ---
    const edges = this.graph.getAllEdges();
    const edgeFloats = edges.length * 6;
    this.ensureCapacity(edgeFloats, false);

    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      const a = this.graph.getVertex(edge.vertexA)!;
      const b = this.graph.getVertex(edge.vertexB)!;
      const off = i * 6;
      this.edgePositionsArray[off]     = a.x;
      this.edgePositionsArray[off + 1] = a.y;
      this.edgePositionsArray[off + 2] = a.z;
      this.edgePositionsArray[off + 3] = b.x;
      this.edgePositionsArray[off + 4] = b.y;
      this.edgePositionsArray[off + 5] = b.z;
    }

    (this.edgeSegments.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.edgeSegments.geometry.setDrawRange(0, edges.length * 2);

    // --- Faces ---
    const faces = this.graph.getAllFaces();
    let faceOffset = 0;

    for (const face of faces) {
      const verts = face.triangulatedVertices;
      if (!verts) continue;
      const needed = faceOffset + verts.length * 3;
      this.ensureCapacity(needed, true);
      for (const v of verts) {
        this.facePositionsArray[faceOffset]     = v.x;
        this.facePositionsArray[faceOffset + 1] = v.y;
        this.facePositionsArray[faceOffset + 2] = v.z;
        faceOffset += 3;
      }
    }

    (this.faceMesh.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.faceMesh.geometry.setDrawRange(0, faceOffset / 3);
    if (faceOffset > 0) this.faceMesh.geometry.computeVertexNormals();
  }

  public dispose(): void {
    for (const obj of this.sceneObjects) {
      this.scene.remove(obj);
    }
    this.edgeSegments.geometry.dispose();
    (this.edgeSegments.material as THREE.Material).dispose();
    this.faceMesh.geometry.dispose();
    (this.faceMesh.material as THREE.Material).dispose();
  }

  private ensureCapacity(needed: number, isFace: boolean): void {
    const arr = isFace ? this.facePositionsArray : this.edgePositionsArray;
    if (arr.length >= needed) return;

    const expanded = new Float32Array(Math.max(arr.length * 2, needed));
    expanded.set(arr);

    if (isFace) {
      this.facePositionsArray = expanded;
      this.faceMesh.geometry.setAttribute('position', new THREE.BufferAttribute(expanded, 3));
    } else {
      this.edgePositionsArray = expanded;
      this.edgeSegments.geometry.setAttribute('position', new THREE.BufferAttribute(expanded, 3));
    }
  }
}

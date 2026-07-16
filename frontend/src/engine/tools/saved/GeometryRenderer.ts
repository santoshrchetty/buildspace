/**
 * GeometryRenderer: Pooled buffer rendering for edges, faces, and preview lines.
 * No per-frame allocations — uses expandable typed arrays with draw range control.
 */

import * as THREE from 'three';
import { TopologyGraph } from '../math/TopologyGraph';

export class GeometryRenderer {
  private edgeSegments: THREE.LineSegments;
  private edgePositionsArray = new Float32Array(6000);

  private faceMesh: THREE.Mesh;
  private facePositionsArray = new Float32Array(9000);

  private previewLine: THREE.Line;
  private previewGeometry: THREE.BufferGeometry;

  private dirty = true;

  constructor(private scene: THREE.Scene, private graph: TopologyGraph) {
    // Edge rendering
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(this.edgePositionsArray, 3));
    edgeGeo.setDrawRange(0, 0);
    this.edgeSegments = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0x222222 }));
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
    this.scene.add(this.faceMesh);

    // Preview rubber-band line
    this.previewGeometry = new THREE.BufferGeometry();
    this.previewGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.previewLine = new THREE.Line(this.previewGeometry, new THREE.LineBasicMaterial({ color: 0xff0000 }));
    this.previewLine.visible = false;
    this.scene.add(this.previewLine);
  }

  public markDirty(): void {
    this.dirty = true;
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

  public updatePreview(pointA: THREE.Vector3, pointB: THREE.Vector3, hexColor: number = 0xff0000): void {
    this.previewLine.visible = true;
    (this.previewLine.material as THREE.LineBasicMaterial).color.setHex(hexColor);
    const arr = (this.previewGeometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    arr[0] = pointA.x; arr[1] = pointA.y; arr[2] = pointA.z;
    arr[3] = pointB.x; arr[4] = pointB.y; arr[5] = pointB.z;
    (this.previewGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  public clearPreview(): void {
    this.previewLine.visible = false;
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
}

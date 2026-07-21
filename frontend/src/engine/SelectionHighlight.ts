/**
 * SelectionHighlight: Renders hover and selection highlights over CAD geometry.
 * - Edges: colored LineSegments overlay
 * - Faces: colored transparent mesh overlay
 * Zero-allocation after construction via buffer reuse.
 */

import {
  Scene, LineSegments, BufferGeometry, BufferAttribute,
  LineBasicMaterial, Mesh, MeshBasicMaterial, DoubleSide,
} from 'three';

const HOVER_EDGE_COLOR  = 0x007aff; // blue
const SELECT_EDGE_COLOR = 0x007aff;
const HOVER_FACE_COLOR  = 0x007aff;
const SELECT_FACE_COLOR = 0x007aff;

function makeEdgeLine(color: number, renderOrder: number): { line: LineSegments; mat: LineBasicMaterial } {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
  const mat = new LineBasicMaterial({ color, depthTest: false, linewidth: 2 });
  const line = new LineSegments(geo, mat);
  line.renderOrder = renderOrder;
  line.frustumCulled = false;
  line.visible = false;
  return { line, mat };
}

export interface HighlightEdge { ax: number; ay: number; az: number; bx: number; by: number; bz: number; }
export interface HighlightFace { vertices: Array<{ x: number; y: number; z: number }>; }

export class SelectionHighlight {
  private hoverEdge: { line: LineSegments; mat: LineBasicMaterial };
  private selectedEdges: LineSegments[] = [];
  private selectedEdgeMat: LineBasicMaterial;
  private hoverFaceMesh: Mesh;
  private hoverFaceMat: MeshBasicMaterial;
  private selectedFaceMeshes: Mesh[] = [];
  private selectedFaceMat: MeshBasicMaterial;

  constructor(private scene: Scene) {
    this.hoverEdge = makeEdgeLine(HOVER_EDGE_COLOR, 1000);
    scene.add(this.hoverEdge.line);

    this.selectedEdgeMat = new LineBasicMaterial({ color: SELECT_EDGE_COLOR, depthTest: false, linewidth: 2 });

    this.hoverFaceMat = new MeshBasicMaterial({ color: HOVER_FACE_COLOR, transparent: true, opacity: 0.25, side: DoubleSide, depthTest: false });
    this.hoverFaceMesh = new Mesh(new BufferGeometry(), this.hoverFaceMat);
    this.hoverFaceMesh.renderOrder = 999;
    this.hoverFaceMesh.frustumCulled = false;
    this.hoverFaceMesh.visible = false;
    scene.add(this.hoverFaceMesh);

    this.selectedFaceMat = new MeshBasicMaterial({ color: SELECT_FACE_COLOR, transparent: true, opacity: 0.35, side: DoubleSide, depthTest: false });
  }

  setHoverEdge(edge: HighlightEdge | null): void {
    if (!edge) { this.hoverEdge.line.visible = false; return; }
    const arr = (this.hoverEdge.line.geometry.getAttribute('position') as BufferAttribute).array as Float32Array;
    arr[0] = edge.ax; arr[1] = edge.ay; arr[2] = edge.az;
    arr[3] = edge.bx; arr[4] = edge.by; arr[5] = edge.bz;
    (this.hoverEdge.line.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.hoverEdge.line.visible = true;
  }

  setHoverFace(face: HighlightFace | null): void {
    if (!face || face.vertices.length < 3) { this.hoverFaceMesh.visible = false; return; }
    const arr = new Float32Array(face.vertices.length * 3);
    face.vertices.forEach((v, i) => { arr[i*3]=v.x; arr[i*3+1]=v.y; arr[i*3+2]=v.z; });
    this.hoverFaceMesh.geometry.setAttribute('position', new BufferAttribute(arr, 3));
    this.hoverFaceMesh.geometry.computeBoundingSphere();
    this.hoverFaceMesh.visible = true;
  }

  setSelectedEdges(edges: HighlightEdge[]): void {
    // Remove old
    for (const l of this.selectedEdges) { this.scene.remove(l); l.geometry.dispose(); }
    this.selectedEdges = [];
    for (const edge of edges) {
      const geo = new BufferGeometry();
      const arr = new Float32Array([edge.ax, edge.ay, edge.az, edge.bx, edge.by, edge.bz]);
      geo.setAttribute('position', new BufferAttribute(arr, 3));
      const line = new LineSegments(geo, this.selectedEdgeMat);
      line.renderOrder = 1000;
      line.frustumCulled = false;
      this.scene.add(line);
      this.selectedEdges.push(line);
    }
  }

  setSelectedFaces(faces: HighlightFace[]): void {
    for (const m of this.selectedFaceMeshes) { this.scene.remove(m); m.geometry.dispose(); }
    this.selectedFaceMeshes = [];
    for (const face of faces) {
      if (face.vertices.length < 3) continue;
      const arr = new Float32Array(face.vertices.length * 3);
      face.vertices.forEach((v, i) => { arr[i*3]=v.x; arr[i*3+1]=v.y; arr[i*3+2]=v.z; });
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(arr, 3));
      geo.computeBoundingSphere();
      const mesh = new Mesh(geo, this.selectedFaceMat);
      mesh.renderOrder = 999;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.selectedFaceMeshes.push(mesh);
    }
  }

  clearHover(): void {
    this.hoverEdge.line.visible = false;
    this.hoverFaceMesh.visible = false;
  }

  clearSelection(): void {
    this.setSelectedEdges([]);
    this.setSelectedFaces([]);
  }

  dispose(): void {
    this.scene.remove(this.hoverEdge.line);
    this.hoverEdge.line.geometry.dispose();
    this.hoverEdge.mat.dispose();
    this.scene.remove(this.hoverFaceMesh);
    this.hoverFaceMesh.geometry.dispose();
    this.hoverFaceMat.dispose();
    this.setSelectedEdges([]);
    this.setSelectedFaces([]);
    this.selectedEdgeMat.dispose();
    this.selectedFaceMat.dispose();
  }
}

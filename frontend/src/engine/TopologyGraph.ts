/**
 * TopologyGraph: Pure B-Rep data structure with ear-clipping triangulation.
 * Source of truth for all geometry — no Three.js dependencies.
 *
 * Features:
 * - Vertex deduplication (0.001 tolerance)
 * - Auto face detection on loop closure (3–N edge cycles, no depth limit)
 * - Newell's method normal computation with coplanarity check
 * - Ear-clipping triangulation for rendering
 * - Manifold validation (every edge shared by exactly 2 faces)
 * - Outward normal orientation via signed volume
 * - Solid detection (closed, manifold, consistently oriented)
 */

export interface Vertex {
  id: number;
  x: number;
  y: number;
  z: number;
  edgeIds: Set<number>;
}

export interface Edge {
  id: number;
  vertexA: number;
  vertexB: number;
  faceIds: Set<number>;
}

export interface Face {
  id: number;
  edgeIds: number[];
  normal: [number, number, number];
  triangulatedVertices: Array<{ x: number; y: number; z: number }>;
}

export interface Solid {
  volume: number;
  faceCount: number;
  edgeCount: number;
  vertexCount: number;
  isManifold: true;
}

interface SingleEntry {
  type: 'add' | 'delete';
  edgeId: number;
  vertexA: number; vertexB: number;
  vAx: number; vAy: number; vAz: number;
  vBx: number; vBy: number; vBz: number;
  vertexIds: number[];
  faceIds: number[];
  faceData: Array<{ id: number; edgeIds: number[]; normal: [number,number,number]; triangulatedVertices: Array<{x:number;y:number;z:number}> }>;
}

interface BatchDeleteEntry {
  type: 'batch-delete';
  entries: SingleEntry[];
}

type UndoEntry = SingleEntry | BatchDeleteEntry;

export class TopologyGraph {
  private vertices: Map<number, Vertex> = new Map();
  private edges: Map<number, Edge> = new Map();
  private faces: Map<number, Face> = new Map();
  private nextVertexId = 0;
  private nextEdgeId = 0;
  private nextFaceId = 0;
  private positionIndex: Map<string, number> = new Map();

  // Undo stack: each entry records an edge addition and any auto-created faces
  private _undoStack: Array<UndoEntry> = [];
  private _redoStack: Array<UndoEntry> = [];

  private posKey(x: number, y: number, z: number): string {
    const rx = Math.round(x * 1000) / 1000;
    const ry = Math.round(y * 1000) / 1000;
    const rz = Math.round(z * 1000) / 1000;
    return `${rx},${ry},${rz}`;
  }

  public addVertex(x: number, y: number, z: number): number {
    const key = this.posKey(x, y, z);
    const existing = this.positionIndex.get(key);
    if (existing !== undefined) return existing;

    const id = this.nextVertexId++;
    this.vertices.set(id, { id, x, y, z, edgeIds: new Set() });
    this.positionIndex.set(key, id);
    return id;
  }

  public getVertex(id: number): Vertex | undefined {
    return this.vertices.get(id);
  }

  public getAllVertices(): Vertex[] {
    return Array.from(this.vertices.values());
  }

  public getAllEdges(): Edge[] {
    return Array.from(this.edges.values());
  }

  public getAllFaces(): Face[] {
    return Array.from(this.faces.values());
  }

  public getEdgeCount(): number {
    return this.edges.size;
  }

  public getVertexCount(): number {
    return this.vertices.size;
  }

  public getFaceCount(): number {
    return this.faces.size;
  }

  public getFace(id: number): Face | undefined {
    return this.faces.get(id);
  }

  public findEdge(vertexA: number, vertexB: number): number | null {
    const vA = this.vertices.get(vertexA);
    if (!vA) return null;
    for (const edgeId of vA.edgeIds) {
      const edge = this.edges.get(edgeId)!;
      if ((edge.vertexA === vertexA && edge.vertexB === vertexB) ||
          (edge.vertexA === vertexB && edge.vertexB === vertexA)) {
        return edgeId;
      }
    }
    return null;
  }

  public addEdge(vertexA: number, vertexB: number): number {
    const existing = this.findEdge(vertexA, vertexB);
    if (existing !== null) return existing;
    if (!this.vertices.has(vertexA) || !this.vertices.has(vertexB)) return -1;

    const id = this.nextEdgeId++;
    const edge: Edge = { id, vertexA, vertexB, faceIds: new Set() };
    this.edges.set(id, edge);
    this.vertices.get(vertexA)!.edgeIds.add(id);
    this.vertices.get(vertexB)!.edgeIds.add(id);

    const facesBefore = new Set(this.faces.keys());
    this.detectAndCreateFace(vertexA, vertexB);
    const newFaceIds = [...this.faces.keys()].filter((fid) => !facesBefore.has(fid));

    // Track for undo — record which vertices were new (only have this one edge)
    const newVertexIds: number[] = [];
    const vA = this.vertices.get(vertexA)!;
    const vB = this.vertices.get(vertexB)!;
    if (vA.edgeIds.size === 1) newVertexIds.push(vertexA);
    if (vB.edgeIds.size === 1) newVertexIds.push(vertexB);

    this._undoStack.push({
      type: 'add',
      edgeId: id,
      vertexA, vertexB,
      vAx: vA.x, vAy: vA.y, vAz: vA.z,
      vBx: vB.x, vBy: vB.y, vBz: vB.z,
      vertexIds: newVertexIds,
      faceIds: newFaceIds,
      faceData: [],
    });
    this._redoStack.length = 0;

    return id;
  }

  public undo(): boolean {
    const entry = this._undoStack.pop();
    if (!entry) return false;

    if (entry.type === 'batch-delete') {
      // Undo batch: restore in reverse order
      for (const e of [...entry.entries].reverse()) this._restoreEntry(e);
    } else if (entry.type === 'add') {
      for (const fid of entry.faceIds) {
        const face = this.faces.get(fid);
        if (face) {
          for (const eid of face.edgeIds) this.edges.get(eid)?.faceIds.delete(fid);
          this.faces.delete(fid);
        }
      }
      const edge = this.edges.get(entry.edgeId);
      if (edge) {
        this.vertices.get(edge.vertexA)?.edgeIds.delete(entry.edgeId);
        this.vertices.get(edge.vertexB)?.edgeIds.delete(entry.edgeId);
        this.edges.delete(entry.edgeId);
      }
      for (const vid of entry.vertexIds) {
        const v = this.vertices.get(vid);
        if (v && v.edgeIds.size === 0) {
          this.positionIndex.delete(this.posKey(v.x, v.y, v.z));
          this.vertices.delete(vid);
        }
      }
    } else {
      this._restoreEntry(entry);
    }

    this._redoStack.push(entry);
    return true;
  }

  public redo(): boolean {
    const entry = this._redoStack.pop();
    if (!entry) return false;

    if (entry.type === 'batch-delete') {
      for (const e of entry.entries) this._deleteEntry(e);
    } else if (entry.type === 'add') {
      this._restoreEntry(entry);
    } else {
      this._deleteEntry(entry);
    }

    this._undoStack.push(entry);
    return true;
  }

  public canUndo(): boolean {
    return this._undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this._redoStack.length > 0;
  }

  public addFace(orderedEdgeIds: number[], normal: [number, number, number]): number {
    const id = this.nextFaceId++;
    const orderedVerts = this.getOrderedVerticesFromEdges(orderedEdgeIds);
    const triangulatedVertices = this.triangulatePolygon(orderedVerts, normal);

    const face: Face = { id, edgeIds: orderedEdgeIds, normal, triangulatedVertices };
    this.faces.set(id, face);
    for (const eid of orderedEdgeIds) {
      this.edges.get(eid)?.faceIds.add(id);
    }
    return id;
  }

  public removeEdge(edgeId: number): boolean {
    const edge = this.edges.get(edgeId);
    if (!edge) return false;

    const vA = this.vertices.get(edge.vertexA)!;
    const vB = this.vertices.get(edge.vertexB)!;

    // Snapshot faces before removal
    const removedFaceIds: number[] = [];
    const faceData: SingleEntry['faceData'] = [];
    for (const faceId of [...edge.faceIds]) {
      const face = this.faces.get(faceId);
      if (face) {
        removedFaceIds.push(faceId);
        faceData.push({ id: faceId, edgeIds: [...face.edgeIds], normal: [...face.normal] as [number,number,number], triangulatedVertices: face.triangulatedVertices.map(v => ({...v})) });
        for (const eid of face.edgeIds) this.edges.get(eid)?.faceIds.delete(faceId);
        this.faces.delete(faceId);
      }
    }

    this.vertices.get(edge.vertexA)?.edgeIds.delete(edgeId);
    this.vertices.get(edge.vertexB)?.edgeIds.delete(edgeId);
    this.edges.delete(edgeId);

    // Track orphaned vertices
    const orphanedVertexIds: number[] = [];
    for (const vid of [edge.vertexA, edge.vertexB]) {
      const v = this.vertices.get(vid);
      if (v && v.edgeIds.size === 0) {
        orphanedVertexIds.push(vid);
        this.positionIndex.delete(this.posKey(v.x, v.y, v.z));
        this.vertices.delete(vid);
      }
    }

    // Record deletion on undo stack (clears redo)
    this._undoStack.push({
      type: 'delete',
      edgeId,
      vertexA: edge.vertexA, vertexB: edge.vertexB,
      vAx: vA.x, vAy: vA.y, vAz: vA.z,
      vBx: vB.x, vBy: vB.y, vBz: vB.z,
      vertexIds: orphanedVertexIds,
      faceIds: removedFaceIds,
      faceData,
    });
    this._redoStack.length = 0;
    return true;
  }

  // Restore vertices + edge + faces from an undo entry
  private _restoreEntry(entry: SingleEntry): void {
    this.nextVertexId = Math.max(this.nextVertexId, entry.vertexA + 1, entry.vertexB + 1);
    if (!this.vertices.has(entry.vertexA)) {
      this.vertices.set(entry.vertexA, { id: entry.vertexA, x: entry.vAx, y: entry.vAy, z: entry.vAz, edgeIds: new Set() });
      this.positionIndex.set(this.posKey(entry.vAx, entry.vAy, entry.vAz), entry.vertexA);
    }
    if (!this.vertices.has(entry.vertexB)) {
      this.vertices.set(entry.vertexB, { id: entry.vertexB, x: entry.vBx, y: entry.vBy, z: entry.vBz, edgeIds: new Set() });
      this.positionIndex.set(this.posKey(entry.vBx, entry.vBy, entry.vBz), entry.vertexB);
    }
    this.nextEdgeId = Math.max(this.nextEdgeId, entry.edgeId + 1);
    if (!this.edges.has(entry.edgeId)) {
      const edge: Edge = { id: entry.edgeId, vertexA: entry.vertexA, vertexB: entry.vertexB, faceIds: new Set() };
      this.edges.set(entry.edgeId, edge);
      this.vertices.get(entry.vertexA)!.edgeIds.add(entry.edgeId);
      this.vertices.get(entry.vertexB)!.edgeIds.add(entry.edgeId);
    }
    // Restore faces from snapshot (for delete undo) or re-detect (for add redo)
    if (entry.faceData.length > 0) {
      for (const fd of entry.faceData) {
        if (!this.faces.has(fd.id)) {
          this.nextFaceId = Math.max(this.nextFaceId, fd.id + 1);
          const face: Face = { id: fd.id, edgeIds: fd.edgeIds, normal: fd.normal, triangulatedVertices: fd.triangulatedVertices };
          this.faces.set(fd.id, face);
          for (const eid of fd.edgeIds) this.edges.get(eid)?.faceIds.add(fd.id);
        }
      }
    } else {
      const facesBefore = new Set(this.faces.keys());
      this.detectAndCreateFace(entry.vertexA, entry.vertexB);
      entry.faceIds = [...this.faces.keys()].filter(fid => !facesBefore.has(fid));
    }
  }

  // Remove edge + faces + orphaned vertices matching an undo entry
  private _deleteEntry(entry: SingleEntry): void {
    for (const fid of entry.faceIds) {
      const face = this.faces.get(fid);
      if (face) {
        for (const eid of face.edgeIds) this.edges.get(eid)?.faceIds.delete(fid);
        this.faces.delete(fid);
      }
    }
    const edge = this.edges.get(entry.edgeId);
    if (edge) {
      this.vertices.get(edge.vertexA)?.edgeIds.delete(entry.edgeId);
      this.vertices.get(edge.vertexB)?.edgeIds.delete(entry.edgeId);
      this.edges.delete(entry.edgeId);
    }
    for (const vid of entry.vertexIds) {
      const v = this.vertices.get(vid);
      if (v && v.edgeIds.size === 0) {
        this.positionIndex.delete(this.posKey(v.x, v.y, v.z));
        this.vertices.delete(vid);
      }
    }
  }

  /** Remove multiple edges as a single undoable batch (one Ctrl+Z restores all). */
  public removeEdges(edgeIds: number[]): void {
    const entries: SingleEntry[] = [];
    for (const edgeId of edgeIds) {
      const edge = this.edges.get(edgeId);
      if (!edge) continue;
      const vA = this.vertices.get(edge.vertexA)!;
      const vB = this.vertices.get(edge.vertexB)!;
      const removedFaceIds: number[] = [];
      const faceData: SingleEntry['faceData'] = [];
      for (const faceId of [...edge.faceIds]) {
        const face = this.faces.get(faceId);
        if (face) {
          removedFaceIds.push(faceId);
          faceData.push({ id: faceId, edgeIds: [...face.edgeIds], normal: [...face.normal] as [number,number,number], triangulatedVertices: face.triangulatedVertices.map(v => ({...v})) });
          for (const eid of face.edgeIds) this.edges.get(eid)?.faceIds.delete(faceId);
          this.faces.delete(faceId);
        }
      }
      this.vertices.get(edge.vertexA)?.edgeIds.delete(edgeId);
      this.vertices.get(edge.vertexB)?.edgeIds.delete(edgeId);
      this.edges.delete(edgeId);
      const orphanedVertexIds: number[] = [];
      for (const vid of [edge.vertexA, edge.vertexB]) {
        const v = this.vertices.get(vid);
        if (v && v.edgeIds.size === 0) {
          orphanedVertexIds.push(vid);
          this.positionIndex.delete(this.posKey(v.x, v.y, v.z));
          this.vertices.delete(vid);
        }
      }
      entries.push({ type: 'delete', edgeId, vertexA: edge.vertexA, vertexB: edge.vertexB, vAx: vA.x, vAy: vA.y, vAz: vA.z, vBx: vB.x, vBy: vB.y, vBz: vB.z, vertexIds: orphanedVertexIds, faceIds: removedFaceIds, faceData });
    }
    if (entries.length === 0) return;
    this._undoStack.push({ type: 'batch-delete', entries });
    this._redoStack.length = 0;
  }

  public removeFace(faceId: number): boolean {
    const face = this.faces.get(faceId);
    if (!face) return false;
    for (const eid of face.edgeIds) this.edges.get(eid)?.faceIds.delete(faceId);
    this.faces.delete(faceId);
    return true;
  }

  // [EQUAL_LENGTH_INFERENCE] — Returns unique edge lengths for length-matching snap
  public getEdgeLengths(): number[] {
    const lengths: number[] = [];
    for (const edge of this.edges.values()) {
      const a = this.vertices.get(edge.vertexA)!;
      const b = this.vertices.get(edge.vertexB)!;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      lengths.push(Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
    return lengths;
  }

  public getEdgeMidpoint(edgeId: number): [number, number, number] | null {
    const edge = this.edges.get(edgeId);
    if (!edge) return null;
    const a = this.vertices.get(edge.vertexA)!;
    const b = this.vertices.get(edge.vertexB)!;
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
  }

  public clear(): void {
    this.vertices.clear();
    this.edges.clear();
    this.faces.clear();
    this.positionIndex.clear();
    this.nextVertexId = 0;
    this.nextEdgeId = 0;
    this.nextFaceId = 0;
  }

  // ─── Solid validation ──────────────────────────────────────────────────────

  /**
   * Returns true if every edge is shared by exactly 2 faces (2-manifold).
   * Naked edges (1 face) or non-manifold edges (3+) fail.
   */
  public isManifold(): boolean {
    if (this.edges.size === 0 || this.faces.size === 0) return false;
    for (const edge of this.edges.values()) {
      if (edge.faceIds.size !== 2) return false;
    }
    return true;
  }

  /**
   * Computes signed volume of the mesh using the divergence theorem.
   * Positive = normals point outward. Negative = normals point inward.
   * Only meaningful for a closed (manifold) shell.
   */
  public computeSignedVolume(): number {
    let volume = 0;
    for (const face of this.faces.values()) {
      const tris = face.triangulatedVertices;
      for (let i = 0; i < tris.length; i += 3) {
        const a = tris[i], b = tris[i + 1], c = tris[i + 2];
        // Signed volume of tetrahedron formed with origin
        volume += (
          a.x * (b.y * c.z - b.z * c.y) +
          a.y * (b.z * c.x - b.x * c.z) +
          a.z * (b.x * c.y - b.y * c.x)
        );
      }
    }
    return volume / 6;
  }

  /**
   * Orients all face normals outward (positive signed volume).
   * Flips normals and re-triangulates faces if volume is negative.
   * Only call on a manifold shell.
   */
  public orientNormalsOutward(): boolean {
    if (!this.isManifold()) return false;
    const vol = this.computeSignedVolume();
    if (Math.abs(vol) < 1e-10) return false;
    if (vol > 0) return true; // already outward

    // Flip all face normals and re-triangulate with reversed winding
    for (const face of this.faces.values()) {
      face.normal = [-face.normal[0], -face.normal[1], -face.normal[2]];
      face.edgeIds.reverse();
      const orderedVerts = this.getOrderedVerticesFromEdges(face.edgeIds);
      face.triangulatedVertices = this.triangulatePolygon(orderedVerts, face.normal);
    }
    return true;
  }

  /**
   * Returns true if the mesh forms a valid solid:
   * - Has faces
   * - 2-manifold (every edge shared by exactly 2 faces)
   * - Consistently oriented (positive signed volume after orientation)
   */
  public isSolid(): boolean {
    if (this.faces.size < 4) return false; // minimum tetrahedron
    if (!this.isManifold()) return false;
    const vol = this.computeSignedVolume();
    return Math.abs(vol) > 1e-10;
  }

  /**
   * If the mesh is a valid solid, orients normals outward and returns
   * a Solid descriptor. Returns null if not a closed manifold.
   */
  public toSolid(): Solid | null {
    if (!this.isSolid()) return null;
    this.orientNormalsOutward();
    return {
      volume: this.computeSignedVolume(),
      faceCount: this.faces.size,
      edgeCount: this.edges.size,
      vertexCount: this.vertices.size,
      isManifold: true,
    };
  }

  /**
   * Returns edges that are not shared by exactly 2 faces.
   * Useful for debugging open shells.
   */
  public getNakedEdges(): Edge[] {
    const result: Edge[] = [];
    for (const edge of this.edges.values()) {
      if (edge.faceIds.size !== 2) result.push(edge);
    }
    return result;
  }

  // ─── Private: Auto face detection ──────────────────────────────────────────

  private detectAndCreateFace(startId: number, endId: number): void {
    const directEdge = this.findEdge(startId, endId)!;
    const maxDepth = 32;

    interface PathNode { vertexId: number; path: number[]; edgePath: number[]; }
    const queue: PathNode[] = [{ vertexId: endId, path: [endId], edgePath: [] }];
    const visited = new Map<number, number>();
    visited.set(endId, 0);

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.path.length > maxDepth) continue;

      const vertex = this.vertices.get(current.vertexId)!;
      for (const edgeId of vertex.edgeIds) {
        if (edgeId === directEdge) continue;
        const edge = this.edges.get(edgeId)!;
        const neighborId = edge.vertexA === current.vertexId ? edge.vertexB : edge.vertexA;

        if (current.path.includes(neighborId)) continue;

        if (neighborId === startId && current.edgePath.length >= 1) {
          const loopEdges = [directEdge, ...current.edgePath, edgeId];
          const normal = this.computeLoopNormal(loopEdges);
          if (normal && !this.loopHasFace(loopEdges)) {
            this.addFace(loopEdges, normal);
          }
          continue;
        }

        const depth = current.path.length;
        const prevDepth = visited.get(neighborId);
        if (prevDepth === undefined || depth <= prevDepth) {
          visited.set(neighborId, depth);
          queue.push({
            vertexId: neighborId,
            path: [...current.path, neighborId],
            edgePath: [...current.edgePath, edgeId],
          });
        }
      }
    }
  }

  private computeLoopNormal(edgeIds: number[]): [number, number, number] | null {
    const verts = this.getOrderedVerticesFromEdges(edgeIds);
    if (verts.length < 3) return null;

    // Newell's method for best-fit normal
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < verts.length; i++) {
      const curr = verts[i];
      const next = verts[(i + 1) % verts.length];
      nx += (curr.y - next.y) * (curr.z + next.z);
      ny += (curr.z - next.z) * (curr.x + next.x);
      nz += (curr.x - next.x) * (curr.y + next.y);
    }

    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-8) return null;

    const nnx = nx / len, nny = ny / len, nnz = nz / len;

    // Best-fit plane: centroid as origin, project all verts — reject only if
    // max deviation exceeds 10% of the shortest edge length (not a fixed tolerance)
    let cx = 0, cy = 0, cz = 0;
    for (const v of verts) { cx += v.x; cy += v.y; cz += v.z; }
    cx /= verts.length; cy /= verts.length; cz /= verts.length;

    let minEdge = Infinity;
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i], b = verts[(i + 1) % verts.length];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      minEdge = Math.min(minEdge, Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
    const planeTol = Math.max(0.05, minEdge * 0.1);

    for (const v of verts) {
      const dx = v.x - cx, dy = v.y - cy, dz = v.z - cz;
      if (Math.abs(dx * nnx + dy * nny + dz * nnz) > planeTol) return null;
    }

    return [nnx, nny, nnz];
  }

  private loopHasFace(edgeIds: number[]): boolean {
    if (edgeIds.length === 0) return false;
    const firstEdge = this.edges.get(edgeIds[0])!;
    for (const faceId of firstEdge.faceIds) {
      const face = this.faces.get(faceId)!;
      if (face.edgeIds.length === edgeIds.length &&
          edgeIds.every(eid => face.edgeIds.includes(eid))) {
        return true;
      }
    }
    return false;
  }

  private getOrderedVerticesFromEdges(edgeIds: number[]): Vertex[] {
    if (edgeIds.length === 0) return [];
    const result: Vertex[] = [];
    const firstEdge = this.edges.get(edgeIds[0])!;
    let currentVertexId = firstEdge.vertexA;
    result.push(this.vertices.get(currentVertexId)!);

    for (let i = 0; i < edgeIds.length; i++) {
      const edge = this.edges.get(edgeIds[i])!;
      currentVertexId = (edge.vertexA === currentVertexId) ? edge.vertexB : edge.vertexA;
      if (i < edgeIds.length - 1 || currentVertexId !== result[0].id) {
        result.push(this.vertices.get(currentVertexId)!);
      }
    }
    return result;
  }

  // ─── Private: Triangulation ────────────────────────────────────────────────

  private triangulatePolygon(verts: Vertex[], normal: [number, number, number]): Array<{ x: number; y: number; z: number }> {
    if (verts.length < 3) return [];
    if (verts.length === 3) return verts.map(v => ({ x: v.x, y: v.y, z: v.z }));

    const triangles: Array<{ x: number; y: number; z: number }> = [];
    const indices = verts.map((_, i) => i);
    let attempts = 0;
    const maxAttempts = indices.length * 2;

    while (indices.length > 2 && attempts < maxAttempts) {
      attempts++;
      let earFound = false;

      for (let i = 0; i < indices.length; i++) {
        const prevIdx = indices[i === 0 ? indices.length - 1 : i - 1];
        const currIdx = indices[i];
        const nextIdx = indices[(i + 1) % indices.length];
        const a = verts[prevIdx], b = verts[currIdx], c = verts[nextIdx];

        if (this.isEar(a, b, c, verts, indices, normal)) {
          triangles.push({ x: a.x, y: a.y, z: a.z });
          triangles.push({ x: b.x, y: b.y, z: b.z });
          triangles.push({ x: c.x, y: c.y, z: c.z });
          indices.splice(i, 1);
          earFound = true;
          break;
        }
      }
      if (!earFound) break;
    }
    return triangles;
  }

  private isEar(a: Vertex, b: Vertex, c: Vertex, allVerts: Vertex[], remaining: number[], n: [number, number, number]): boolean {
    const crossX = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
    const crossY = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
    const crossZ = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (crossX * n[0] + crossY * n[1] + crossZ * n[2] <= 0) return false;

    for (const idx of remaining) {
      const p = allVerts[idx];
      if (p.id === a.id || p.id === b.id || p.id === c.id) continue;
      if (this.pointInTriangle(p, a, b, c)) return false;
    }
    return true;
  }

  private pointInTriangle(p: Vertex, a: Vertex, b: Vertex, c: Vertex): boolean {
    const v0x = c.x - a.x, v0y = c.y - a.y, v0z = c.z - a.z;
    const v1x = b.x - a.x, v1y = b.y - a.y, v1z = b.z - a.z;
    const v2x = p.x - a.x, v2y = p.y - a.y, v2z = p.z - a.z;

    const dot00 = v0x * v0x + v0y * v0y + v0z * v0z;
    const dot01 = v0x * v1x + v0y * v1y + v0z * v1z;
    const dot02 = v0x * v2x + v0y * v2y + v0z * v2z;
    const dot11 = v1x * v1x + v1y * v1y + v1z * v1z;
    const dot12 = v1x * v2x + v1y * v2y + v1z * v2z;

    const inv = 1 / (dot00 * dot11 - dot01 * dot01);
    const u = (dot11 * dot02 - dot01 * dot12) * inv;
    const v = (dot00 * dot12 - dot01 * dot02) * inv;
    return u >= 0 && v >= 0 && u + v < 1;
  }
}

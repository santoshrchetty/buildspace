/**
 * TopologyGraph: Pure B-Rep data structure with ear-clipping triangulation.
 * Source of truth for all geometry — no Three.js dependencies.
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

export class TopologyGraph {
  private vertices: Map<number, Vertex> = new Map();
  private edges: Map<number, Edge> = new Map();
  private faces: Map<number, Face> = new Map();
  private nextVertexId = 0;
  private nextEdgeId = 0;
  private nextFaceId = 0;

  private positionIndex: Map<string, number> = new Map();

  private posKey(x: number, y: number, z: number): string {
    // Round to 3 decimal places (0.001 unit tolerance)
    // Prevents floating-point drift from creating duplicate vertices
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

    const id = this.nextEdgeId++;
    const edge: Edge = { id, vertexA, vertexB, faceIds: new Set() };
    this.edges.set(id, edge);
    this.vertices.get(vertexA)!.edgeIds.add(id);
    this.vertices.get(vertexB)!.edgeIds.add(id);

    // Auto-detect closed loops and create faces
    this.detectAndCreateFace(vertexA, vertexB);

    return id;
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

  public getEdgeMidpoint(edgeId: number): [number, number, number] | null {
    const edge = this.edges.get(edgeId);
    if (!edge) return null;
    const a = this.vertices.get(edge.vertexA)!;
    const b = this.vertices.get(edge.vertexB)!;
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
  }

  /**
   * After adding an edge between A and B, search for short cycles (3–6 edges)
   * that form closed coplanar loops. A single edge can close multiple faces
   * (e.g., the last edge of a cube closes both a side face and the top face).
   */
  private detectAndCreateFace(startId: number, endId: number): void {
    const directEdge = this.findEdge(startId, endId)!;
    const maxDepth = 6;

    // BFS from BOTH endpoints to find all minimal cycles through the new edge.
    // We run BFS from endId back to startId, collecting ALL paths (not just first).
    interface PathNode { vertexId: number; path: number[]; edgePath: number[]; }
    const queue: PathNode[] = [{ vertexId: endId, path: [endId], edgePath: [] }];
    // Track visited per depth-level to allow multiple paths of same length
    const visited = new Map<number, number>(); // vertexId → depth first seen
    visited.set(endId, 0);

    const foundFaces: number[][] = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.path.length > maxDepth) continue;

      const vertex = this.vertices.get(current.vertexId)!;
      for (const edgeId of vertex.edgeIds) {
        if (edgeId === directEdge) continue;
        const edge = this.edges.get(edgeId)!;
        const neighborId = edge.vertexA === current.vertexId ? edge.vertexB : edge.vertexA;

        // Don't revisit vertices already in this path (avoid non-simple cycles)
        if (current.path.includes(neighborId)) continue;

        if (neighborId === startId && current.edgePath.length >= 1) {
          const loopEdges = [directEdge, ...current.edgePath, edgeId];
          const normal = this.computeLoopNormal(loopEdges);
          if (normal && !this.loopHasFace(loopEdges)) {
            this.addFace(loopEdges, normal);
            foundFaces.push(loopEdges);
          }
          continue; // Don't return — keep searching for more cycles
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

    // Newell's method for polygon normal
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < verts.length; i++) {
      const curr = verts[i];
      const next = verts[(i + 1) % verts.length];
      nx += (curr.y - next.y) * (curr.z + next.z);
      ny += (curr.z - next.z) * (curr.x + next.x);
      nz += (curr.x - next.x) * (curr.y + next.y);
    }

    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-8) return null; // Degenerate (collinear points)

    // Coplanarity check: all vertices must lie on the plane defined by the normal
    const refX = verts[0].x, refY = verts[0].y, refZ = verts[0].z;
    const nnx = nx / len, nny = ny / len, nnz = nz / len;
    for (let i = 2; i < verts.length; i++) {
      const dx = verts[i].x - refX;
      const dy = verts[i].y - refY;
      const dz = verts[i].z - refZ;
      if (Math.abs(dx * nnx + dy * nny + dz * nnz) > 0.001) return null;
    }

    return [nnx, nny, nnz];
  }

  private loopHasFace(edgeIds: number[]): boolean {
    // A face exists if all edges share a common faceId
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
      // Skip the closing vertex (same as first) for a closed loop
      if (i < edgeIds.length - 1 || currentVertexId !== result[0].id) {
        result.push(this.vertices.get(currentVertexId)!);
      }
    }
    return result;
  }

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
    // Cross product of (b-a) x (c-a) dotted with face normal must be positive (convex)
    const crossX = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
    const crossY = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
    const crossZ = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (crossX * n[0] + crossY * n[1] + crossZ * n[2] <= 0) return false;

    // Ensure no other vertex lies inside this triangle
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

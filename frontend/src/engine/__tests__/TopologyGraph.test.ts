import { TopologyGraph } from '../TopologyGraph';

describe('TopologyGraph', () => {
  let graph: TopologyGraph;

  beforeEach(() => {
    graph = new TopologyGraph();
  });

  describe('vertex management', () => {
    it('creates vertices with unique IDs', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(1, 0, 0);
      expect(a).not.toBe(b);
      expect(graph.getVertexCount()).toBe(2);
    });

    it('deduplicates vertices within tolerance', () => {
      const a = graph.addVertex(1, 2, 3);
      const b = graph.addVertex(1.0004, 2.0004, 3.0004);
      expect(a).toBe(b);
      expect(graph.getVertexCount()).toBe(1);
    });

    it('does not deduplicate vertices beyond tolerance', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(0.002, 0, 0);
      expect(a).not.toBe(b);
    });
  });

  describe('edge management', () => {
    it('creates edges between vertices', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(5, 0, 0);
      const e = graph.addEdge(a, b);
      expect(graph.getEdgeCount()).toBe(1);
      expect(graph.findEdge(a, b)).toBe(e);
      expect(graph.findEdge(b, a)).toBe(e);
    });

    it('deduplicates edges', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(5, 0, 0);
      const e1 = graph.addEdge(a, b);
      const e2 = graph.addEdge(b, a);
      expect(e1).toBe(e2);
      expect(graph.getEdgeCount()).toBe(1);
    });

    it('computes edge midpoints', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(4, 2, 6);
      const e = graph.addEdge(a, b);
      expect(graph.getEdgeMidpoint(e)).toEqual([2, 1, 3]);
    });
  });

  describe('auto face detection', () => {
    it('detects a triangle on loop closure', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(5, 0, 0);
      const c = graph.addVertex(2.5, 0, 4);
      graph.addEdge(a, b);
      graph.addEdge(b, c);
      expect(graph.getFaceCount()).toBe(0);
      graph.addEdge(c, a); // closes the loop
      expect(graph.getFaceCount()).toBe(1);
    });

    it('detects a quad on loop closure', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(5, 0, 0);
      const c = graph.addVertex(5, 0, 5);
      const d = graph.addVertex(0, 0, 5);
      graph.addEdge(a, b);
      graph.addEdge(b, c);
      graph.addEdge(c, d);
      expect(graph.getFaceCount()).toBe(0);
      graph.addEdge(d, a);
      expect(graph.getFaceCount()).toBe(1);
    });

    it('does not create face for non-coplanar loop', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(5, 0, 0);
      const c = graph.addVertex(5, 3, 5); // off-plane
      const d = graph.addVertex(0, 0, 5);
      graph.addEdge(a, b);
      graph.addEdge(b, c);
      graph.addEdge(c, d);
      graph.addEdge(d, a);
      expect(graph.getFaceCount()).toBe(0);
    });

    it('detects multiple faces sharing an edge (cube scenario)', () => {
      // Draw a "T" shape: bottom quad + triangle sharing one edge
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(4, 0, 0);
      const c = graph.addVertex(4, 0, 4);
      const d = graph.addVertex(0, 0, 4);
      // Bottom quad
      graph.addEdge(a, b);
      graph.addEdge(b, c);
      graph.addEdge(c, d);
      graph.addEdge(d, a);
      expect(graph.getFaceCount()).toBe(1);

      // Triangle sharing edge b-c
      const e = graph.addVertex(4, 4, 2); // above b-c midpoint
      graph.addEdge(b, e);
      graph.addEdge(e, c);
      expect(graph.getFaceCount()).toBe(2);
    });
  });

  describe('triangulation', () => {
    it('triangulates a quad into 2 triangles (6 vertices)', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(5, 0, 0);
      const c = graph.addVertex(5, 0, 5);
      const d = graph.addVertex(0, 0, 5);
      graph.addEdge(a, b);
      graph.addEdge(b, c);
      graph.addEdge(c, d);
      graph.addEdge(d, a);

      const faces = graph.getAllFaces();
      expect(faces).toHaveLength(1);
      // 2 triangles × 3 vertices = 6
      expect(faces[0].triangulatedVertices).toHaveLength(6);
    });

    it('triangulates a triangle into 3 vertices', () => {
      const a = graph.addVertex(0, 0, 0);
      const b = graph.addVertex(3, 0, 0);
      const c = graph.addVertex(1.5, 0, 3);
      graph.addEdge(a, b);
      graph.addEdge(b, c);
      graph.addEdge(c, a);

      const faces = graph.getAllFaces();
      expect(faces[0].triangulatedVertices).toHaveLength(3);
    });
  });

  describe('cube wireframe (12 edges, 6 faces)', () => {
    it('builds a complete cube with auto face detection', () => {
      // 8 vertices of a unit cube
      const v = [
        graph.addVertex(0, 0, 0), // 0
        graph.addVertex(1, 0, 0), // 1
        graph.addVertex(1, 0, 1), // 2
        graph.addVertex(0, 0, 1), // 3
        graph.addVertex(0, 1, 0), // 4
        graph.addVertex(1, 1, 0), // 5
        graph.addVertex(1, 1, 1), // 6
        graph.addVertex(0, 1, 1), // 7
      ];

      // Bottom face edges
      graph.addEdge(v[0], v[1]);
      graph.addEdge(v[1], v[2]);
      graph.addEdge(v[2], v[3]);
      graph.addEdge(v[3], v[0]); // closes bottom → 1 face

      // Top face edges
      graph.addEdge(v[4], v[5]);
      graph.addEdge(v[5], v[6]);
      graph.addEdge(v[6], v[7]);
      graph.addEdge(v[7], v[4]); // closes top → 2 faces

      // Vertical edges (each closes a side face)
      graph.addEdge(v[0], v[4]);
      graph.addEdge(v[1], v[5]);
      graph.addEdge(v[2], v[6]);
      graph.addEdge(v[3], v[7]);

      expect(graph.getVertexCount()).toBe(8);
      expect(graph.getEdgeCount()).toBe(12);
      expect(graph.getFaceCount()).toBe(6);
    });
  });

  describe('clear', () => {
    it('resets all state', () => {
      graph.addVertex(0, 0, 0);
      graph.addVertex(1, 0, 0);
      graph.addEdge(0, 1);
      graph.clear();
      expect(graph.getVertexCount()).toBe(0);
      expect(graph.getEdgeCount()).toBe(0);
      expect(graph.getFaceCount()).toBe(0);
    });
  });
});

describe('Solid validation', () => {
  let graph: TopologyGraph;

  beforeEach(() => {
    graph = new TopologyGraph();
  });

  function buildCube(g: TopologyGraph) {
    const v = [
      g.addVertex(0, 0, 0), g.addVertex(1, 0, 0),
      g.addVertex(1, 0, 1), g.addVertex(0, 0, 1),
      g.addVertex(0, 1, 0), g.addVertex(1, 1, 0),
      g.addVertex(1, 1, 1), g.addVertex(0, 1, 1),
    ];
    // Bottom
    g.addEdge(v[0], v[1]); g.addEdge(v[1], v[2]);
    g.addEdge(v[2], v[3]); g.addEdge(v[3], v[0]);
    // Top
    g.addEdge(v[4], v[5]); g.addEdge(v[5], v[6]);
    g.addEdge(v[6], v[7]); g.addEdge(v[7], v[4]);
    // Verticals
    g.addEdge(v[0], v[4]); g.addEdge(v[1], v[5]);
    g.addEdge(v[2], v[6]); g.addEdge(v[3], v[7]);
  }

  it('cube is manifold (every edge has 2 faces)', () => {
    buildCube(graph);
    expect(graph.isManifold()).toBe(true);
  });

  it('cube has no naked edges', () => {
    buildCube(graph);
    expect(graph.getNakedEdges()).toHaveLength(0);
  });

  it('cube isSolid() returns true', () => {
    buildCube(graph);
    expect(graph.isSolid()).toBe(true);
  });

  it('cube signed volume is non-zero', () => {
    buildCube(graph);
    const vol = graph.computeSignedVolume();
    expect(Math.abs(vol)).toBeCloseTo(1, 1); // unit cube = volume 1
  });

  it('orientNormalsOutward makes volume positive', () => {
    buildCube(graph);
    graph.orientNormalsOutward();
    expect(graph.computeSignedVolume()).toBeGreaterThan(0);
  });

  it('toSolid() returns descriptor for closed cube', () => {
    buildCube(graph);
    const solid = graph.toSolid();
    expect(solid).not.toBeNull();
    expect(solid!.isManifold).toBe(true);
    expect(solid!.faceCount).toBe(6);
    expect(solid!.edgeCount).toBe(12);
    expect(solid!.vertexCount).toBe(8);
    expect(solid!.volume).toBeCloseTo(1, 1);
  });

  it('open shell is not manifold', () => {
    // Only bottom face — 4 edges each with 1 face
    const a = graph.addVertex(0, 0, 0);
    const b = graph.addVertex(1, 0, 0);
    const c = graph.addVertex(1, 0, 1);
    const d = graph.addVertex(0, 0, 1);
    graph.addEdge(a, b); graph.addEdge(b, c);
    graph.addEdge(c, d); graph.addEdge(d, a);
    expect(graph.isManifold()).toBe(false);
    expect(graph.isSolid()).toBe(false);
  });

  it('open shell has naked edges', () => {
    const a = graph.addVertex(0, 0, 0);
    const b = graph.addVertex(1, 0, 0);
    const c = graph.addVertex(1, 0, 1);
    const d = graph.addVertex(0, 0, 1);
    graph.addEdge(a, b); graph.addEdge(b, c);
    graph.addEdge(c, d); graph.addEdge(d, a);
    expect(graph.getNakedEdges()).toHaveLength(4);
  });

  it('toSolid() returns null for open shell', () => {
    const a = graph.addVertex(0, 0, 0);
    const b = graph.addVertex(1, 0, 0);
    const c = graph.addVertex(1, 0, 1);
    graph.addEdge(a, b); graph.addEdge(b, c); graph.addEdge(c, a);
    expect(graph.toSolid()).toBeNull();
  });

  it('fewer than 4 faces cannot be solid', () => {
    // Tetrahedron needs 4 faces minimum
    const a = graph.addVertex(0, 0, 0);
    const b = graph.addVertex(1, 0, 0);
    const c = graph.addVertex(0.5, 0, 1);
    graph.addEdge(a, b); graph.addEdge(b, c); graph.addEdge(c, a);
    expect(graph.isSolid()).toBe(false);
  });
});

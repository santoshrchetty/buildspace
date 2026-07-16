/**
 * End-to-end test: Build a 3D cube from individual line edges → solidify.
 * Simulates what happens when a user draws 12 lines and presses Shift+S.
 */
import { TopologyGraph } from '../TopologyGraph';

describe('Cube from lines → makeSolid', () => {
  it('draws a 3×3×3 cube edge-by-edge and solidifies', () => {
    const graph = new TopologyGraph();

    // 8 vertices of a 3×3×3 cube
    const v0 = graph.addVertex(0, 0, 0);
    const v1 = graph.addVertex(3, 0, 0);
    const v2 = graph.addVertex(3, 0, 3);
    const v3 = graph.addVertex(0, 0, 3);
    const v4 = graph.addVertex(0, 3, 0);
    const v5 = graph.addVertex(3, 3, 0);
    const v6 = graph.addVertex(3, 3, 3);
    const v7 = graph.addVertex(0, 3, 3);

    // Draw bottom face (4 lines on ground plane Y=0)
    graph.addEdge(v0, v1); // line 1
    graph.addEdge(v1, v2); // line 2
    graph.addEdge(v2, v3); // line 3
    graph.addEdge(v3, v0); // line 4 — closes bottom face

    expect(graph.getFaceCount()).toBe(1); // auto-detected

    // Draw top face (4 lines on plane Y=3)
    graph.addEdge(v4, v5); // line 5
    graph.addEdge(v5, v6); // line 6
    graph.addEdge(v6, v7); // line 7
    graph.addEdge(v7, v4); // line 8 — closes top face

    expect(graph.getFaceCount()).toBe(2);

    // Draw 4 vertical edges connecting top to bottom
    graph.addEdge(v0, v4); // line 9
    graph.addEdge(v1, v5); // line 10
    graph.addEdge(v2, v6); // line 11
    graph.addEdge(v3, v7); // line 12 — closes all 4 side faces

    // All 6 faces should be auto-detected
    expect(graph.getEdgeCount()).toBe(12);
    expect(graph.getFaceCount()).toBe(6);

    // Before solidify — verify it's not yet oriented
    expect(graph.isManifold()).toBe(true);
    expect(graph.isSolid()).toBe(true);

    // Solidify (equivalent to Shift+S / makeSolid())
    const solid = graph.toSolid();

    expect(solid).not.toBeNull();
    expect(solid!.isManifold).toBe(true);
    expect(solid!.volume).toBeCloseTo(27, 1); // 3×3×3 = 27
    expect(solid!.faceCount).toBe(6);
    expect(solid!.edgeCount).toBe(12);
    expect(solid!.vertexCount).toBe(8);

    // After solidify — normals are outward (positive volume)
    expect(graph.computeSignedVolume()).toBeGreaterThan(0);
  });

  it('partial cube (9 lines) cannot be solidified', () => {
    const graph = new TopologyGraph();

    const v0 = graph.addVertex(0, 0, 0);
    const v1 = graph.addVertex(3, 0, 0);
    const v2 = graph.addVertex(3, 0, 3);
    const v3 = graph.addVertex(0, 0, 3);
    const v4 = graph.addVertex(0, 3, 0);
    const v5 = graph.addVertex(3, 3, 0);
    const v6 = graph.addVertex(3, 3, 3);
    const v7 = graph.addVertex(0, 3, 3);

    // Bottom face
    graph.addEdge(v0, v1);
    graph.addEdge(v1, v2);
    graph.addEdge(v2, v3);
    graph.addEdge(v3, v0);

    // Top face
    graph.addEdge(v4, v5);
    graph.addEdge(v5, v6);
    graph.addEdge(v6, v7);
    graph.addEdge(v7, v4);

    // Only 1 vertical (need 4)
    graph.addEdge(v0, v4);

    expect(graph.isManifold()).toBe(false);
    expect(graph.isSolid()).toBe(false);
    expect(graph.toSolid()).toBeNull();
    expect(graph.getNakedEdges().length).toBeGreaterThan(0);
  });

  it('solidify is idempotent — calling twice gives same result', () => {
    const graph = new TopologyGraph();

    const v = [
      graph.addVertex(0, 0, 0), graph.addVertex(1, 0, 0),
      graph.addVertex(1, 0, 1), graph.addVertex(0, 0, 1),
      graph.addVertex(0, 1, 0), graph.addVertex(1, 1, 0),
      graph.addVertex(1, 1, 1), graph.addVertex(0, 1, 1),
    ];
    graph.addEdge(v[0], v[1]); graph.addEdge(v[1], v[2]);
    graph.addEdge(v[2], v[3]); graph.addEdge(v[3], v[0]);
    graph.addEdge(v[4], v[5]); graph.addEdge(v[5], v[6]);
    graph.addEdge(v[6], v[7]); graph.addEdge(v[7], v[4]);
    graph.addEdge(v[0], v[4]); graph.addEdge(v[1], v[5]);
    graph.addEdge(v[2], v[6]); graph.addEdge(v[3], v[7]);

    const solid1 = graph.toSolid();
    const solid2 = graph.toSolid();

    expect(solid1!.volume).toBeCloseTo(solid2!.volume, 5);
    expect(graph.computeSignedVolume()).toBeGreaterThan(0);
  });
});

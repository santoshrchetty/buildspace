/**
 * Integration test: Draw a cube with LineToolEngine → feed into TopologyGraph → verify solid.
 */
import { LineToolEngine } from '../lineToolEngine';
import type { Vec3, ToolCommand } from '../lineToolEngine';
import { TopologyGraph } from '../../TopologyGraph';

interface SketchPlane {
  origin: [number, number, number];
  normal: [number, number, number];
  xAxis: [number, number, number];
  yAxis: [number, number, number];
}

const GROUND: SketchPlane = { origin: [0, 0, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] };
const GROUND_TOP: SketchPlane = { origin: [0, 2, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] };
const FRONT: SketchPlane = { origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0], yAxis: [0, 1, 0] };
const SIDE: SketchPlane = { origin: [0, 0, 0], normal: [1, 0, 0], xAxis: [0, 0, 1], yAxis: [0, 1, 0] };

function snap(world: Vec3) { return { world, isGeometrySnap: false }; }

function typedSegment(engine: LineToolEngine, axis: string, moveTarget: Vec3, plane: SketchPlane, length: string) {
  engine.keyDown(axis);
  engine.pointerMove(snap(moveTarget), plane);
  for (const ch of length) engine.keyDown(ch);
  engine.keyDown('Enter');
}

describe('Line-drawn cube → solid validation', () => {
  it('12 line commands produce a manifold solid in TopologyGraph', () => {
    const engine = new LineToolEngine();
    const commands: ToolCommand[] = [];
    engine.onCommand((cmd) => commands.push(cmd));

    // Bottom face: A→B→C→D→A
    engine.pointerDown(snap([0, 0, 0]), GROUND);
    typedSegment(engine, 'x', [2, 0, 0.1], GROUND, '2');
    typedSegment(engine, 'z', [2.1, 0, 2], GROUND, '2');
    typedSegment(engine, 'x', [-1, 0, 2], GROUND, '2');
    typedSegment(engine, 'z', [0, 0, -1], GROUND, '2');
    engine.keyDown('Escape');

    // Top face: E→F→G→H→E
    engine.pointerDown(snap([0, 2, 0]), GROUND_TOP);
    typedSegment(engine, 'x', [2, 2, 0.1], GROUND_TOP, '2');
    typedSegment(engine, 'z', [2, 2, 2], GROUND_TOP, '2');
    typedSegment(engine, 'x', [-1, 2, 2], GROUND_TOP, '2');
    typedSegment(engine, 'z', [0, 2, -1], GROUND_TOP, '2');
    engine.keyDown('Escape');

    // 4 vertical edges
    engine.pointerDown(snap([0, 0, 0]), FRONT);
    typedSegment(engine, 'y', [0.1, 2, 0], FRONT, '2');
    engine.keyDown('Escape');

    engine.pointerDown(snap([2, 0, 0]), FRONT);
    typedSegment(engine, 'y', [2, 2, 0.1], FRONT, '2');
    engine.keyDown('Escape');

    engine.pointerDown(snap([2, 0, 2]), SIDE);
    typedSegment(engine, 'y', [2, 2, 2], SIDE, '2');
    engine.keyDown('Escape');

    engine.pointerDown(snap([0, 0, 2]), SIDE);
    typedSegment(engine, 'y', [0, 2, 2.1], SIDE, '2');
    engine.keyDown('Escape');

    expect(commands).toHaveLength(12);

    // Feed all committed lines into TopologyGraph
    const graph = new TopologyGraph();
    let lastPoint: Vec3 | null = null;
    for (const cmd of commands) {
      if (cmd.type === 'commit_line') {
        const vA = graph.addVertex(cmd.from[0], cmd.from[1], cmd.from[2]);
        const vB = graph.addVertex(cmd.to[0], cmd.to[1], cmd.to[2]);
        if (vA !== vB) graph.addEdge(vA, vB);
        lastPoint = cmd.to;
      } else if (cmd.type === 'append_point') {
        if (lastPoint) {
          const vA = graph.addVertex(lastPoint[0], lastPoint[1], lastPoint[2]);
          const vB = graph.addVertex(cmd.point[0], cmd.point[1], cmd.point[2]);
          if (vA !== vB) graph.addEdge(vA, vB);
        }
        lastPoint = cmd.point;
      }
    }

    // Verify topology
    expect(graph.getVertexCount()).toBe(8);
    expect(graph.getEdgeCount()).toBe(12);
    expect(graph.getFaceCount()).toBe(6);

    // Verify solid
    expect(graph.isManifold()).toBe(true);
    expect(graph.getNakedEdges()).toHaveLength(0);
    expect(graph.isSolid()).toBe(true);

    // Verify volume (2×2×2 cube = 8)
    graph.orientNormalsOutward();
    const vol = graph.computeSignedVolume();
    expect(vol).toBeCloseTo(8, 1);

    // Verify toSolid() descriptor
    const solid = graph.toSolid();
    expect(solid).not.toBeNull();
    expect(solid!.volume).toBeCloseTo(8, 1);
    expect(solid!.faceCount).toBe(6);
    expect(solid!.edgeCount).toBe(12);
    expect(solid!.vertexCount).toBe(8);
    expect(solid!.isManifold).toBe(true);
  });

  it('incomplete cube (missing one edge) is not solid', () => {
    const graph = new TopologyGraph();
    const v = [
      graph.addVertex(0, 0, 0), graph.addVertex(2, 0, 0),
      graph.addVertex(2, 0, 2), graph.addVertex(0, 0, 2),
      graph.addVertex(0, 2, 0), graph.addVertex(2, 2, 0),
      graph.addVertex(2, 2, 2), graph.addVertex(0, 2, 2),
    ];
    // Bottom
    graph.addEdge(v[0], v[1]); graph.addEdge(v[1], v[2]);
    graph.addEdge(v[2], v[3]); graph.addEdge(v[3], v[0]);
    // Top
    graph.addEdge(v[4], v[5]); graph.addEdge(v[5], v[6]);
    graph.addEdge(v[6], v[7]); graph.addEdge(v[7], v[4]);
    // Only 3 verticals (missing v[3]→v[7])
    graph.addEdge(v[0], v[4]); graph.addEdge(v[1], v[5]);
    graph.addEdge(v[2], v[6]);

    expect(graph.isManifold()).toBe(false);
    expect(graph.isSolid()).toBe(false);
    expect(graph.getNakedEdges().length).toBeGreaterThan(0);
    expect(graph.toSolid()).toBeNull();
  });
});

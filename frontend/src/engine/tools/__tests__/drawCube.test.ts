/**
 * Integration test: Draw a wireframe cube using LineToolEngine.
 * Three.js convention: X=right, Y=up, Z=depth.
 */
import { LineToolEngine, dist3 } from '../lineToolEngine';
import type { Vec3, ToolCommand } from '../lineToolEngine';

interface SketchPlane {
  origin: [number, number, number];
  normal: [number, number, number];
  xAxis: [number, number, number];
  yAxis: [number, number, number];
}

// Ground plane (XZ at Y=0), Front plane (XY at Z=0), Side plane (YZ at X=0)
const GROUND: SketchPlane = { origin: [0, 0, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] };
const FRONT: SketchPlane  = { origin: [0, 0, 0], normal: [0, 0, 1], xAxis: [1, 0, 0], yAxis: [0, 1, 0] };
const SIDE: SketchPlane   = { origin: [0, 0, 0], normal: [1, 0, 0], xAxis: [0, 0, 1], yAxis: [0, 1, 0] };

// Cube 2×2×2: Bottom Y=0, Top Y=2
const A: Vec3 = [0, 0, 0], B: Vec3 = [2, 0, 0], C: Vec3 = [2, 0, 2], D: Vec3 = [0, 0, 2];
const E: Vec3 = [0, 2, 0], F: Vec3 = [2, 2, 0], G: Vec3 = [2, 2, 2], H: Vec3 = [0, 2, 2];

function snap(world: Vec3) { return { world, isGeometrySnap: false }; }

function typedSegment(engine: LineToolEngine, axis: string, moveTarget: Vec3, plane: SketchPlane, length: string) {
  engine.keyDown(axis);
  engine.pointerMove(snap(moveTarget), plane);
  for (const ch of length) engine.keyDown(ch);
  engine.keyDown('Enter');
}

describe('Draw a cube with axis lock + view/plane switching', () => {
  let engine: LineToolEngine;
  let commands: ToolCommand[];

  beforeEach(() => {
    engine = new LineToolEngine();
    commands = [];
    engine.onCommand((cmd) => commands.push(cmd));
  });

  it('draws all 12 edges of a cube', () => {
    // ── Bottom face (XZ plane at Y=0): A→B→C→D→A ──
    engine.pointerDown(snap(A), GROUND);
    typedSegment(engine, 'x', [2, 0, 0.1], GROUND, '2');   // A→B (+X)
    typedSegment(engine, 'z', [2.1, 0, 2], GROUND, '2');   // B→C (+Z)
    typedSegment(engine, 'x', [-1, 0, 2], GROUND, '2');    // C→D (-X)
    typedSegment(engine, 'z', [0, 0, -1], GROUND, '2');    // D→A (-Z)
    engine.keyDown('Escape');

    expect(commands).toHaveLength(4);
    expect(commands[0].type).toBe('commit_line');
    expect(commands[1].type).toBe('append_point');

    // ── Top face (XZ plane at Y=2): E→F→G→H→E ──
    const GROUND_TOP: SketchPlane = { origin: [0, 2, 0], normal: [0, 1, 0], xAxis: [1, 0, 0], yAxis: [0, 0, 1] };
    engine.pointerDown(snap(E), GROUND_TOP);
    typedSegment(engine, 'x', [2, 2, 0.1], GROUND_TOP, '2');  // E→F
    typedSegment(engine, 'z', [2, 2, 2], GROUND_TOP, '2');    // F→G
    typedSegment(engine, 'x', [-1, 2, 2], GROUND_TOP, '2');   // G→H
    typedSegment(engine, 'z', [0, 2, -1], GROUND_TOP, '2');   // H→E
    engine.keyDown('Escape');

    expect(commands).toHaveLength(8);
    expect(commands[4].type).toBe('commit_line');

    // ── 4 vertical edges using Y lock (Y=up in Three.js) ──
    engine.pointerDown(snap(A), FRONT);
    typedSegment(engine, 'y', [0.1, 2, 0], FRONT, '2');
    engine.keyDown('Escape');

    engine.pointerDown(snap(B), FRONT);
    typedSegment(engine, 'y', [2, 2, 0.1], FRONT, '2');
    engine.keyDown('Escape');

    engine.pointerDown(snap(C), SIDE);
    typedSegment(engine, 'y', [2, 2, 2], SIDE, '2');
    engine.keyDown('Escape');

    engine.pointerDown(snap(D), SIDE);
    typedSegment(engine, 'y', [0, 2, 2.1], SIDE, '2');
    engine.keyDown('Escape');

    // ── Verify 12 total commands ──
    expect(commands).toHaveLength(12);

    if (commands[0].type === 'commit_line') {
      expectVec3(commands[0].from, A);
      expectVec3(commands[0].to, B);
    }
    if (commands[4].type === 'commit_line') {
      expectVec3(commands[4].from, E);
      expectVec3(commands[4].to, F);
    }
    if (commands[8].type === 'commit_line') {
      expectVec3(commands[8].from, A);
      expectVec3(commands[8].to, E);
    }
  });

  it('Y axis lock constrains to vertical (Three.js Y=up)', () => {
    engine.pointerDown(snap([1, 0, 1]), GROUND);
    engine.keyDown('y');
    engine.pointerMove(snap([5, 7, 9]), GROUND);
    const p = engine.state.previewWorld!;
    expect(p[0]).toBeCloseTo(1);
    expect(p[1]).toBeCloseTo(7);
    expect(p[2]).toBeCloseTo(1);
  });

  it('switching axis lock mid-draw works', () => {
    engine.pointerDown(snap([0, 0, 0]), GROUND);

    engine.keyDown('x');
    engine.pointerMove(snap([3, 1, 2]), GROUND);
    expect(engine.state.previewWorld).toEqual([3, 0, 0]);

    engine.keyDown('y');
    engine.pointerMove(snap([3, 5, 2]), GROUND);
    expect(engine.state.previewWorld).toEqual([0, 5, 0]);

    engine.keyDown('ArrowDown');
    engine.pointerMove(snap([3, 5, 2]), GROUND);
    expect(engine.state.previewWorld).toEqual([3, 5, 2]);
  });
});

function expectVec3(actual: Vec3, expected: Vec3) {
  expect(actual[0]).toBeCloseTo(expected[0], 1);
  expect(actual[1]).toBeCloseTo(expected[1], 1);
  expect(actual[2]).toBeCloseTo(expected[2], 1);
}

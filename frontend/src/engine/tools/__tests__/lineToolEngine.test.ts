/**
 * Unit tests for LineToolEngine.
 *
 * Demonstrates that the CAD engine tool logic is fully testable
 * without React, React Three Fiber, DOM, or a browser.
 */
import { LineToolEngine, dist3, constrainToWorldAxis, inferWorldAxis } from '../lineToolEngine';
import type { Vec3, ToolCommand } from '../lineToolEngine';

interface SketchPlane {
  origin: [number, number, number];
  normal: [number, number, number];
  xAxis: [number, number, number];
  yAxis: [number, number, number];
}

const GROUND_PLANE: SketchPlane = {
  origin: [0, 0, 0],
  normal: [0, 1, 0],
  xAxis: [1, 0, 0],
  yAxis: [0, 0, 1],
};

const FRONT_PLANE: SketchPlane = {
  origin: [0, 0, 0],
  normal: [0, 0, 1],
  xAxis: [1, 0, 0],
  yAxis: [0, 1, 0],
};

describe('LineToolEngine', () => {
  let engine: LineToolEngine;
  let commands: ToolCommand[];

  beforeEach(() => {
    engine = new LineToolEngine();
    commands = [];
    engine.onCommand((cmd) => commands.push(cmd));
  });

  describe('state machine phases', () => {
    it('starts in idle phase', () => {
      expect(engine.state.phase).toBe('idle');
      expect(engine.state.startWorld).toBeNull();
    });

    it('transitions to drawing after first click', () => {
      engine.pointerDown({ world: [1, 0, 2], isGeometrySnap: false }, GROUND_PLANE);
      expect(engine.state.phase).toBe('drawing');
      expect(engine.state.startWorld).toEqual([1, 0, 2]);
    });

    it('resets to idle on Escape', () => {
      engine.pointerDown({ world: [1, 0, 2], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('Escape');
      expect(engine.state.phase).toBe('idle');
    });
  });

  describe('line creation', () => {
    it('emits commit_line on second click', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.pointerDown({ world: [3, 0, 0], isGeometrySnap: false }, GROUND_PLANE);

      expect(commands).toHaveLength(1);
      expect(commands[0].type).toBe('commit_line');
      if (commands[0].type === 'commit_line') {
        expect(commands[0].from).toEqual([0, 0, 0]);
        expect(commands[0].to).toEqual([3, 0, 0]);
      }
    });

    it('rejects zero-length segments', () => {
      engine.pointerDown({ world: [1, 0, 1], isGeometrySnap: false }, GROUND_PLANE);
      const changed = engine.pointerDown({ world: [1, 0, 1], isGeometrySnap: false }, GROUND_PLANE);
      expect(changed).toBe(false);
      expect(commands).toHaveLength(0);
    });

    it('chains with append_point after first segment', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.pointerDown({ world: [3, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.pointerDown({ world: [3, 0, 4], isGeometrySnap: false }, GROUND_PLANE);

      expect(commands).toHaveLength(2);
      expect(commands[1].type).toBe('append_point');
      if (commands[1].type === 'append_point') {
        expect(commands[1].point).toEqual([3, 0, 4]);
      }
    });
  });

  describe('axis constraint', () => {
    it('constrains to X axis when locked', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('x');
      engine.pointerMove({ world: [5, 0, 3], isGeometrySnap: false }, GROUND_PLANE);
      expect(engine.state.previewWorld![0]).toBeCloseTo(5);
      expect(engine.state.previewWorld![1]).toBeCloseTo(0);
      expect(engine.state.previewWorld![2]).toBeCloseTo(0);
    });

    it('constrains to Y axis (up) when locked', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('y');
      engine.pointerMove({ world: [5, 3, 2], isGeometrySnap: false }, GROUND_PLANE);
      expect(engine.state.previewWorld![0]).toBeCloseTo(0);
      expect(engine.state.previewWorld![1]).toBeCloseTo(3);
      expect(engine.state.previewWorld![2]).toBeCloseTo(0);
    });

    it('constrains to Z axis (depth) when locked', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('z');
      engine.pointerMove({ world: [5, 3, 7], isGeometrySnap: false }, GROUND_PLANE);
      expect(engine.state.previewWorld![0]).toBeCloseTo(0);
      expect(engine.state.previewWorld![1]).toBeCloseTo(0);
      expect(engine.state.previewWorld![2]).toBeCloseTo(7);
    });

    it('pressing same axis key twice unlocks', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('x');
      expect(engine.state.axisLock).toBe('x');
      engine.keyDown('x');
      expect(engine.state.axisLock).toBeNull();
    });

    it('ArrowDown unlocks axis', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('x');
      engine.keyDown('ArrowDown');
      expect(engine.state.axisLock).toBeNull();
    });

    it('arrow keys map to axes: Right=X, Left=Y, Up=Z', () => {
      engine.keyDown('ArrowRight'); expect(engine.state.axisLock).toBe('x');
      engine.keyDown('ArrowLeft');  expect(engine.state.axisLock).toBe('y');
      engine.keyDown('ArrowUp');    expect(engine.state.axisLock).toBe('z');
      engine.keyDown('ArrowDown');  expect(engine.state.axisLock).toBeNull();
    });
  });

  describe('typed length input', () => {
    it('commits segment at typed length along preview direction', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.pointerMove({ world: [10, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('5');
      expect(engine.state.typeBuffer).toBe('5');
      engine.keyDown('Enter');
      expect(commands).toHaveLength(1);
      if (commands[0].type === 'commit_line') {
        expect(commands[0].to[0]).toBeCloseTo(5);
        expect(commands[0].to[2]).toBeCloseTo(0);
      }
    });

    it('supports decimal input', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.pointerMove({ world: [10, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('2'); engine.keyDown('.'); engine.keyDown('5');
      engine.keyDown('Enter');
      if (commands[0].type === 'commit_line') {
        expect(commands[0].to[0]).toBeCloseTo(2.5);
      }
    });

    it('backspace removes last character', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, GROUND_PLANE);
      engine.keyDown('1'); engine.keyDown('2'); engine.keyDown('Backspace');
      expect(engine.state.typeBuffer).toBe('1');
    });
  });

  describe('setStartPoint', () => {
    it('sets start without requiring pointer event', () => {
      engine.setStartPoint([5, 0, 5]);
      expect(engine.state.phase).toBe('drawing');
      expect(engine.state.startWorld).toEqual([5, 0, 5]);
    });
  });

  describe('works on different planes', () => {
    it('front plane', () => {
      engine.pointerDown({ world: [0, 0, 0], isGeometrySnap: false }, FRONT_PLANE);
      engine.pointerDown({ world: [3, 4, 0], isGeometrySnap: false }, FRONT_PLANE);
      expect(commands).toHaveLength(1);
      if (commands[0].type === 'commit_line') {
        expect(commands[0].from).toEqual([0, 0, 0]);
        expect(commands[0].to).toEqual([3, 4, 0]);
      }
    });
  });
});

describe('utility functions', () => {
  it('dist3 computes euclidean distance', () => {
    expect(dist3([0, 0, 0], [3, 4, 0])).toBeCloseTo(5);
    expect(dist3([1, 1, 1], [1, 1, 1])).toBe(0);
  });

  it('inferWorldAxis returns dominant axis (Three.js convention)', () => {
    expect(inferWorldAxis(5, 0, 0.1)).toBe('x');
    expect(inferWorldAxis(0.1, 3, 0.1)).toBe('y');
    expect(inferWorldAxis(0.1, 0, 5)).toBe('z');
    expect(inferWorldAxis(0, 0, 0)).toBeNull();
  });

  it('constrainToWorldAxis locks to X', () => {
    const r = constrainToWorldAxis([5, 2, 3], [0, 0, 0], 'x');
    expect(r).toEqual([5, 0, 0]);
  });

  it('constrainToWorldAxis locks to Y (up)', () => {
    const r = constrainToWorldAxis([5, 3, 2], [0, 0, 0], 'y');
    expect(r[0]).toBeCloseTo(0);
    expect(r[1]).toBeCloseTo(3);
    expect(r[2]).toBeCloseTo(0);
  });

  it('constrainToWorldAxis locks to Z (depth)', () => {
    const r = constrainToWorldAxis([5, 2, 3], [0, 0, 0], 'z');
    expect(r[0]).toBeCloseTo(0);
    expect(r[1]).toBeCloseTo(0);
    expect(r[2]).toBeCloseTo(3);
  });
});

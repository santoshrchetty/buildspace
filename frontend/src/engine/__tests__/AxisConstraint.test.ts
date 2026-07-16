import { Vector3 } from 'three';
import { checkAxisSnap, type AxisSnapResult, type AxisLock } from '../AxisConstraint';

describe('AxisConstraint', () => {
  let result: AxisSnapResult;

  beforeEach(() => {
    result = { snappedPoint: new Vector3(), color: null };
  });

  describe('forced axis lock', () => {
    it('locks to X axis (red)', () => {
      const start = new Vector3(0, 0, 0);
      const raw = new Vector3(3, 2, 4);
      checkAxisSnap(start, raw, result, null, 'x');
      expect(result.snappedPoint.x).toBeCloseTo(3);
      expect(result.snappedPoint.y).toBeCloseTo(0);
      expect(result.snappedPoint.z).toBeCloseTo(0);
      expect(result.color).toBe(0xff3b30);
    });

    it('locks to Y axis (green, up)', () => {
      const start = new Vector3(1, 1, 1);
      const raw = new Vector3(5, 7, 3);
      checkAxisSnap(start, raw, result, null, 'y');
      expect(result.snappedPoint.x).toBeCloseTo(1);
      expect(result.snappedPoint.y).toBeCloseTo(7);
      expect(result.snappedPoint.z).toBeCloseTo(1);
      expect(result.color).toBe(0x34c759);
    });

    it('locks to Z axis (blue, depth)', () => {
      const start = new Vector3(2, 3, 0);
      const raw = new Vector3(5, 1, 8);
      checkAxisSnap(start, raw, result, null, 'z');
      expect(result.snappedPoint.x).toBeCloseTo(2);
      expect(result.snappedPoint.y).toBeCloseTo(3);
      expect(result.snappedPoint.z).toBeCloseTo(8);
      expect(result.color).toBe(0x007aff);
    });

    it('handles negative direction on locked axis', () => {
      const start = new Vector3(5, 0, 0);
      const raw = new Vector3(2, 1, 1);
      checkAxisSnap(start, raw, result, null, 'x');
      expect(result.snappedPoint.x).toBeCloseTo(2);
      expect(result.snappedPoint.y).toBeCloseTo(0);
      expect(result.snappedPoint.z).toBeCloseTo(0);
    });
  });

  describe('auto-snap (no lock)', () => {
    it('snaps to X when movement is mostly horizontal', () => {
      const start = new Vector3(0, 0, 0);
      const raw = new Vector3(10, 0.1, 0.1);
      checkAxisSnap(start, raw, result);
      expect(result.color).toBe(0xff3b30);
      expect(result.snappedPoint.x).toBeCloseTo(10, 0);
      expect(result.snappedPoint.y).toBeCloseTo(0, 0);
      expect(result.snappedPoint.z).toBeCloseTo(0, 0);
    });

    it('snaps to Y when movement is mostly vertical', () => {
      const start = new Vector3(0, 0, 0);
      const raw = new Vector3(0.1, 10, 0.1);
      checkAxisSnap(start, raw, result);
      expect(result.color).toBe(0x34c759);
    });

    it('snaps to Z when movement is mostly depth', () => {
      const start = new Vector3(0, 0, 0);
      const raw = new Vector3(0.1, 0.1, 10);
      checkAxisSnap(start, raw, result);
      expect(result.color).toBe(0x007aff);
    });

    it('does not snap when angle exceeds threshold (diagonal)', () => {
      const start = new Vector3(0, 0, 0);
      const raw = new Vector3(5, 5, 0); // 45° — well beyond 5° threshold
      checkAxisSnap(start, raw, result);
      expect(result.color).toBeNull();
      expect(result.snappedPoint.x).toBeCloseTo(5);
      expect(result.snappedPoint.y).toBeCloseTo(5);
    });

    it('returns raw point when delta is zero-length', () => {
      const start = new Vector3(3, 3, 3);
      const raw = new Vector3(3, 3, 3);
      checkAxisSnap(start, raw, result);
      expect(result.color).toBeNull();
    });
  });

  describe('inferred parallel constraint', () => {
    it('snaps to inferred direction when closer than global axes', () => {
      const start = new Vector3(0, 0, 0);
      // Direction at 30° from X in XZ plane
      const inferDir = new Vector3(Math.cos(0.5), 0, Math.sin(0.5)).normalize();
      // Raw point nearly along that direction
      const raw = new Vector3(inferDir.x * 5 + 0.01, 0, inferDir.z * 5 + 0.01);
      checkAxisSnap(start, raw, result, inferDir);
      expect(result.color).toBe(0xaf52de); // magenta
    });

    it('prefers global axis when closer than inferred', () => {
      const start = new Vector3(0, 0, 0);
      const inferDir = new Vector3(1, 1, 0).normalize(); // 45° diagonal
      const raw = new Vector3(10, 0.1, 0); // nearly pure X
      checkAxisSnap(start, raw, result, inferDir);
      expect(result.color).toBe(0xff3b30); // red X wins
    });
  });

  describe('from non-origin start point', () => {
    it('constrains relative to start, not origin', () => {
      const start = new Vector3(5, 3, 2);
      const raw = new Vector3(12, 3.1, 2.1);
      checkAxisSnap(start, raw, result, null, 'x');
      expect(result.snappedPoint.x).toBeCloseTo(12);
      expect(result.snappedPoint.y).toBeCloseTo(3);
      expect(result.snappedPoint.z).toBeCloseTo(2);
    });
  });
});

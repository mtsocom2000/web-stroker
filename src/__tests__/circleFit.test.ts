import { describe, it, expect } from 'vitest';
import {
  fitCircleKasa,
  generateFittedCirclePoints,
  generateFittedArcPoints,
} from '../predict/circleFit';
import type { Point } from '../types';

function makeArcPoints(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  count: number,
  radialNoise: (i: number) => number = () => 0
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = startAngle + t * (endAngle - startAngle);
    const ri = r + radialNoise(i);
    pts.push({
      x: cx + ri * Math.cos(angle),
      y: cy + ri * Math.sin(angle),
    });
  }
  return pts;
}

describe('fitCircleKasa (centered Kåsa + Gauss-Newton)', () => {
  it('fits a perfect circle accurately even far from origin (translation invariant)', () => {
    const pts = makeArcPoints(10000, -5000, 80, 0, Math.PI * 2, 60);
    const exact = fitCircleKasa(pts, { resample: false });
    expect(exact).not.toBeNull();
    expect(exact!.isCircle).toBe(true);
    expect(exact!.center.x).toBeCloseTo(10000, 3);
    expect(exact!.center.y).toBeCloseTo(-5000, 3);
    expect(exact!.radius).toBeCloseTo(80, 3);

    const res = fitCircleKasa(pts);
    expect(res).not.toBeNull();
    expect(res!.isCircle).toBe(true);
    expect(res!.isArc).toBe(false);
    expect(res!.center.x).toBeCloseTo(10000, 0);
    expect(res!.center.y).toBeCloseTo(-5000, 0);
    expect(res!.radius).toBeCloseTo(80, 0);
    expect(res!.normalizedRms).toBeLessThan(0.01);
    expect(res!.angularSpan).toBeGreaterThan(Math.PI * 1.9);
  });

  it('recognizes a slightly open noisy hand-drawn circle (~310 deg)', () => {
    const pts = makeArcPoints(
      50,
      30,
      100,
      0,
      (310 * Math.PI) / 180,
      50,
      (i) => Math.sin(i * 1.3) * 4 // ~4% radial wobble
    );
    const res = fitCircleKasa(pts);

    expect(res).not.toBeNull();
    expect(res!.isCircle).toBe(true);
    expect(res!.normalizedRms).toBeLessThan(0.08);
    expect(res!.angularSpan).toBeGreaterThan(Math.PI * 1.5);
  });

  it('recognizes an overdrawn circle (~420 deg)', () => {
    const pts = makeArcPoints(0, 0, 60, 0, (420 * Math.PI) / 180, 70);
    const res = fitCircleKasa(pts);

    expect(res).not.toBeNull();
    expect(res!.isCircle).toBe(true);
    expect(res!.radius).toBeCloseTo(60, 0);
  });

  it('rejects an elongated ellipse (axis ratio 1.875) as not a circle', () => {
    const pts: Point[] = [];
    for (let i = 0; i < 60; i++) {
      const angle = (i / 60) * 2 * Math.PI;
      pts.push({
        x: 150 * Math.cos(angle),
        y: 80 * Math.sin(angle),
      });
    }
    const res = fitCircleKasa(pts);

    expect(res).not.toBeNull();
    expect(res!.isCircle).toBe(false);
    expect(res!.normalizedRms).toBeGreaterThan(0.15);
  });

  it('recognizes a 150 deg arc as isArc (not isCircle) with accurate radius', () => {
    const pts = makeArcPoints(20, -40, 120, 0.2, 0.2 + (150 * Math.PI) / 180, 40);
    const res = fitCircleKasa(pts);

    expect(res).not.toBeNull();
    expect(res!.isCircle).toBe(false);
    expect(res!.isArc).toBe(true);
    expect(res!.center.x).toBeCloseTo(20, 1);
    expect(res!.center.y).toBeCloseTo(-40, 1);
    expect(res!.radius).toBeCloseTo(120, 1);
  });

  it('returns null for collinear points (straight line)', () => {
    const pts: Point[] = Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: i * 5 + 3 }));
    const res = fitCircleKasa(pts);
    expect(res).toBeNull();
  });

  it('generates closed circle points and directional arc points', () => {
    const circlePts = generateFittedCirclePoints({ x: 10, y: 20 }, 50, 32);
    expect(circlePts).toHaveLength(33);
    expect(circlePts[0].x).toBeCloseTo(circlePts[32].x, 5);
    expect(circlePts[0].y).toBeCloseTo(circlePts[32].y, 5);

    const rawArc = makeArcPoints(0, 0, 100, 0, Math.PI / 2, 20);
    const arcPts = generateFittedArcPoints(rawArc, { x: 0, y: 0 }, 100);
    expect(arcPts.length).toBeGreaterThanOrEqual(12);
    expect(arcPts[0].x).toBeCloseTo(100, 1);
    expect(arcPts[arcPts.length - 1].y).toBeCloseTo(100, 1);
  });
});

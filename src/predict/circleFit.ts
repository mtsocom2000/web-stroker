import type { Point } from '../types';

export interface CircleFitOptions {
  /** Resample stroke uniformly by arc length before fitting (default: true) */
  resample?: boolean;
  /** Target number of resampled points when resampling is enabled (default: 64) */
  resampleCount?: number;
  /** Number of Gauss-Newton geometric refinement iterations (default: 5, 0 to disable) */
  gaussNewtonIterations?: number;
  /** Max normalized RMS error (RMS / r) for a valid circle (default: 0.12) */
  maxCircleRmsRatio?: number;
  /** Minimum angular span (radians) for a full circle (default: 1.5 * PI = 270 deg) */
  minCircleSpan?: number;
  /** Max normalized RMS error (RMS / r) for a valid arc (default: 0.10) */
  maxArcRmsRatio?: number;
  /** Minimum angular span (radians) for an arc (default: PI / 4 = 45 deg) */
  minArcSpan?: number;
}

export interface KasaCircleFitResult {
  center: Point;
  radius: number;
  /** Geometric root-mean-square radial error */
  rms: number;
  /** Normalized error: rms / radius */
  normalizedRms: number;
  /** Largest angular gap (radians) on the fitted circle */
  maxGap: number;
  /** Angular coverage: 2 * PI - maxGap (radians, in [0, 2*PI]) */
  angularSpan: number;
  /** Whether the stroke passes full-circle validation */
  isCircle: boolean;
  /** Whether the stroke passes arc validation */
  isArc: boolean;
}

const DEFAULT_OPTIONS: Required<CircleFitOptions> = {
  resample: true,
  resampleCount: 64,
  gaussNewtonIterations: 5,
  maxCircleRmsRatio: 0.12,
  minCircleSpan: Math.PI * 1.5, // 270 degrees
  maxArcRmsRatio: 0.10,
  minArcSpan: Math.PI / 4, // 45 degrees
};

/**
 * Resample a polyline uniformly by arc length so dense pause clusters
 * (e.g., at stroke start/end) do not bias the moment sums.
 */
export function resampleByArcLengthUniform(points: Point[], targetCount: number): Point[] {
  if (points.length < 2 || targetCount < 2) return points;

  const cumLen: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const segLen = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cumLen.push(cumLen[i - 1] + segLen);
  }

  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 1e-6) return points;

  const step = totalLen / (targetCount - 1);
  const resampled: Point[] = [points[0]];
  let segIdx = 0;

  for (let k = 1; k < targetCount - 1; k++) {
    const targetDist = k * step;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segLen = segEnd - segStart;
    const t = segLen > 1e-9 ? (targetDist - segStart) / segLen : 0;
    const p0 = points[segIdx];
    const p1 = points[segIdx + 1];
    resampled.push({
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
    });
  }

  resampled.push(points[points.length - 1]);
  return resampled;
}

/**
 * Solve a 3x3 symmetric linear system A * x = b using Gaussian elimination with partial pivoting.
 */
function solve3x3(A: number[][], b: number[]): [number, number, number] | null {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];

  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < 3; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-12) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let row = col + 1; row < 3; row++) {
      const factor = M[row][col] / pivot;
      for (let j = col; j < 4; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  const x: [number, number, number] = [0, 0, 0];
  for (let row = 2; row >= 0; row--) {
    let sum = M[row][3];
    for (let j = row + 1; j < 3; j++) {
      sum -= M[row][j] * x[j];
    }
    x[row] = sum / M[row][row];
  }

  return x;
}

function computeGeometricRms(points: Point[], cx: number, cy: number, r: number): number {
  let sumSq = 0;
  for (const p of points) {
    const e = Math.hypot(p.x - cx, p.y - cy) - r;
    sumSq += e * e;
  }
  return Math.sqrt(sumSq / points.length);
}

/**
 * Centered Kåsa algebraic circle fit with optional Gauss-Newton geometric refinement
 * and angular coverage validation.
 *
 * Steps:
 * 1. Center coordinates around mean (mx, my) so sum(u_i) = sum(v_i) = 0.
 * 2. Compute moment sums S_uu, S_vv, S_uv, S_uuu, S_vvv, S_uvv, S_uuv.
 * 3. Solve 2x2 normal equations via Cramer's rule; reject collinear inputs.
 * 4. Recover center (mx + a, my + b) and radius sqrt(a^2 + b^2 + (S_uu + S_vv) / n).
 * 5. Optional Gauss-Newton iterations to minimize true geometric radial distance.
 * 6. Validate normalized RMS error and angular span via max consecutive gap.
 */
export function fitCircleKasa(
  points: Point[],
  options: CircleFitOptions = {}
): KasaCircleFitResult | null {
  if (points.length < 3) return null;

  const opts = { ...DEFAULT_OPTIONS, ...options };
  const fitPoints =
    opts.resample && points.length >= 6
      ? resampleByArcLengthUniform(points, opts.resampleCount)
      : points;

  const n = fitPoints.length;

  // Step 1: Center around mean (mx, my)
  let mx = 0;
  let my = 0;
  for (const p of fitPoints) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;

  // Step 2: Moment sums
  let Suu = 0;
  let Svv = 0;
  let Suv = 0;
  let Suuu = 0;
  let Svvv = 0;
  let Suvv = 0;
  let Suuv = 0;

  for (const p of fitPoints) {
    const u = p.x - mx;
    const v = p.y - my;
    const uu = u * u;
    const vv = v * v;
    Suu += uu;
    Svv += vv;
    Suv += u * v;
    Suuu += uu * u;
    Svvv += vv * v;
    Suvv += u * vv;
    Suuv += uu * v;
  }

  // Step 3 & 4: Normal equations & Cramer's rule
  const det = Suu * Svv - Suv * Suv;
  if (Math.abs(det) <= 1e-12 * Suu * Svv || Math.abs(det) < 1e-12) {
    return null; // Collinear points
  }

  const pVal = 0.5 * (Suuu + Suvv);
  const qVal = 0.5 * (Svvv + Suuv);

  const a = (pVal * Svv - Suv * qVal) / det;
  const b = (Suu * qVal - Suv * pVal) / det;

  // Step 5: Circle parameters
  let cx = mx + a;
  let cy = my + b;
  const rSq = a * a + b * b + (Suu + Svv) / n;
  if (rSq <= 0 || !Number.isFinite(rSq)) return null;
  let r = Math.sqrt(rSq);
  if (r < 1e-3 || !Number.isFinite(r)) return null;

  // Optional Gauss-Newton geometric refinement (reduces short-arc bias)
  let currentRms = computeGeometricRms(fitPoints, cx, cy, r);
  for (let iter = 0; iter < opts.gaussNewtonIterations; iter++) {
    const JtJ = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const Jtf = [0, 0, 0];

    for (const pt of fitPoints) {
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < 1e-9) continue;

      const fi = d - r;
      const j0 = -dx / d;
      const j1 = -dy / d;
      const j2 = -1;

      JtJ[0][0] += j0 * j0;
      JtJ[0][1] += j0 * j1;
      JtJ[0][2] += j0 * j2;
      JtJ[1][1] += j1 * j1;
      JtJ[1][2] += j1 * j2;
      JtJ[2][2] += j2 * j2;

      Jtf[0] -= j0 * fi;
      Jtf[1] -= j1 * fi;
      Jtf[2] -= j2 * fi;
    }

    JtJ[1][0] = JtJ[0][1];
    JtJ[2][0] = JtJ[0][2];
    JtJ[2][1] = JtJ[1][2];

    const delta = solve3x3(JtJ, Jtf);
    if (!delta) break;

    const nextCx = cx + delta[0];
    const nextCy = cy + delta[1];
    const nextR = r + delta[2];
    if (nextR <= 1e-3 || !Number.isFinite(nextR)) break;

    const nextRms = computeGeometricRms(fitPoints, nextCx, nextCy, nextR);
    if (nextRms <= currentRms) {
      cx = nextCx;
      cy = nextCy;
      r = nextR;
      currentRms = nextRms;
      if (Math.hypot(delta[0], delta[1], delta[2]) < 1e-6) break;
    } else {
      break;
    }
  }

  // Step 6a: Fit error on original points
  const rms = computeGeometricRms(points, cx, cy, r);
  const normalizedRms = r > 0 ? rms / r : Infinity;

  // Step 6b: Arc coverage via sorted angles and max gap (including wrap-around)
  const angles = points.map((pt) => Math.atan2(pt.y - cy, pt.x - cx));
  angles.sort((x, y) => x - y);

  let maxGap = 2 * Math.PI - (angles[angles.length - 1] - angles[0]);
  for (let i = 1; i < angles.length; i++) {
    const gap = angles[i] - angles[i - 1];
    if (gap > maxGap) {
      maxGap = gap;
    }
  }
  const angularSpan = Math.max(0, Math.min(2 * Math.PI, 2 * Math.PI - maxGap));

  const isCircle =
    normalizedRms <= opts.maxCircleRmsRatio && angularSpan >= opts.minCircleSpan;
  const isArc =
    !isCircle &&
    normalizedRms <= opts.maxArcRmsRatio &&
    angularSpan >= opts.minArcSpan;

  return {
    center: { x: cx, y: cy },
    radius: r,
    rms,
    normalizedRms,
    maxGap,
    angularSpan,
    isCircle,
    isArc,
  };
}

/**
 * Step 7: Emit N uniform points around a fitted circle (closed loop).
 */
export function generateFittedCirclePoints(
  center: Point,
  radius: number,
  numPoints: number = 64
): Point[] {
  const result: Point[] = [];
  for (let k = 0; k <= numPoints; k++) {
    const t = (2 * Math.PI * k) / numPoints;
    result.push({
      x: center.x + radius * Math.cos(t),
      y: center.y + radius * Math.sin(t),
    });
  }
  return result;
}

/**
 * Emit uniform points along a fitted arc following the user's stroke direction.
 */
export function generateFittedArcPoints(
  originalPoints: Point[],
  center: Point,
  radius: number
): Point[] {
  if (originalPoints.length < 2) return originalPoints;

  // Unwrap angles along the drawn path to preserve exact direction & sweep
  const startAngle = Math.atan2(
    originalPoints[0].y - center.y,
    originalPoints[0].x - center.x
  );
  let totalSweep = 0;
  let prevAngle = startAngle;

  for (let i = 1; i < originalPoints.length; i++) {
    const angle = Math.atan2(
      originalPoints[i].y - center.y,
      originalPoints[i].x - center.x
    );
    let diff = angle - prevAngle;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    totalSweep += diff;
    prevAngle = angle;
  }

  if (Math.abs(totalSweep) < Math.PI / 12) {
    return [originalPoints[0], originalPoints[originalPoints.length - 1]];
  }

  const clampedSweep = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, totalSweep));
  const numPoints = Math.max(12, Math.ceil(Math.abs(clampedSweep) / (Math.PI / 24)));
  const result: Point[] = [];

  for (let i = 0; i <= numPoints; i++) {
    const t = i / numPoints;
    const angle = startAngle + t * clampedSweep;
    result.push({
      x: center.x + radius * Math.cos(angle),
      y: center.y + radius * Math.sin(angle),
    });
  }

  return result;
}

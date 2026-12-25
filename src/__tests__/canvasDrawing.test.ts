import { describe, it, expect, beforeEach, vi } from 'vitest';
import { drawStroke } from '../utils/canvasDrawing';
import type { Point } from '../types';

function createMockCanvasContext(): CanvasRenderingContext2D {
  const mockCtx: Record<string, unknown> = {
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    _fillStyle: '',
    _globalAlpha: 1,
    get fillStyle() { return this._fillStyle; },
    set fillStyle(v) { this._fillStyle = v; },
    get globalAlpha() { return this._globalAlpha; },
    set globalAlpha(v) { this._globalAlpha = v; },
  };
  return mockCtx as unknown as CanvasRenderingContext2D;
}

const mockWorldToScreen = (x: number, y: number) => ({ x, y });

describe('canvasDrawing', () => {
  let ctx: CanvasRenderingContext2D;

  beforeEach(() => {
    ctx = createMockCanvasContext();
  });

  describe('drawStroke', () => {
    it('does nothing for fewer than 2 points', () => {
      drawStroke(ctx, [], '#000', 4, mockWorldToScreen, 1);
      drawStroke(ctx, [{ x: 0, y: 0 }], '#000', 4, mockWorldToScreen, 1);
      expect(ctx.arc).not.toHaveBeenCalled();
    });

    it('draws interpolated stamps along a stroke and resets globalAlpha', () => {
      const points: Point[] = [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ];
      drawStroke(ctx, points, '#ff0000', 4, mockWorldToScreen, 0.5);
      expect(ctx.arc).toHaveBeenCalled();
      expect(ctx.fill).toHaveBeenCalled();
      expect(ctx.fillStyle).toBe('#ff0000');
      expect(ctx.globalAlpha).toBe(1);
    });
  });
});

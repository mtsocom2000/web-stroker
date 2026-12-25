import type { Point, Stroke } from '../types';
import type { Renderer } from './Renderer';
import { worldToScreen, screenToWorld, type ViewState } from '../utils/coordinates';

/**
 * Lightweight Canvas2D Renderer for analog freehand strokes
 */
export class Canvas2DRenderer implements Renderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private container: HTMLElement | null = null;
  private viewState: ViewState = { zoom: 1, panX: 0, panY: 0 };
  private width = 0;
  private height = 0;
  private dpr = 1;
  private strokes: Stroke[] = [];
  private needsRedraw = true;

  initialize(container: HTMLElement): void {
    this.container = container;
    this.dpr = window.devicePixelRatio || 1;

    this.canvas = document.createElement('canvas');
    this.canvas.style.position = 'absolute';
    this.canvas.style.top = '0';
    this.canvas.style.left = '0';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none';

    this.ctx = this.canvas.getContext('2d');
    if (!this.ctx) {
      throw new Error('Failed to get 2D context');
    }

    container.appendChild(this.canvas);
    this.resize();
  }

  dispose(): void {
    this.strokes = [];
    if (this.canvas && this.container && this.container.contains(this.canvas)) {
      this.container.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx = null;
    this.container = null;
  }

  resize(): void {
    if (!this.canvas || !this.container || !this.ctx) return;

    this.width = this.container.clientWidth;
    this.height = this.container.clientHeight;

    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(this.dpr, this.dpr);

    this.needsRedraw = true;
    this.render();
  }

  setViewState(zoom: number, panX: number, panY: number): void {
    this.viewState = { zoom, panX, panY };
    this.needsRedraw = true;
  }

  setStrokes(strokes: Stroke[]): void {
    this.strokes = strokes;
    this.needsRedraw = true;
  }

  addStroke(stroke: Stroke): void {
    this.strokes = [...this.strokes, stroke];
    this.needsRedraw = true;
  }

  removeStroke(strokeId: string): void {
    this.strokes = this.strokes.filter((s) => s.id !== strokeId);
    this.needsRedraw = true;
  }

  clearStrokes(): void {
    this.strokes = [];
    this.needsRedraw = true;
  }

  render(): void {
    if (!this.ctx || !this.needsRedraw) return;

    this.ctx.clearRect(0, 0, this.width, this.height);

    for (const stroke of this.strokes) {
      this.renderStroke(stroke);
    }

    this.needsRedraw = false;
  }

  private renderStroke(stroke: Stroke): void {
    if (!this.ctx) return;

    const points =
      stroke.displayPoints && stroke.displayPoints.length > 0
        ? stroke.displayPoints
        : stroke.smoothedPoints && stroke.smoothedPoints.length > 0
          ? stroke.smoothedPoints
          : stroke.points;

    if (points.length < 2) return;

    this.ctx.beginPath();
    const first = this.worldToScreen(points[0]);
    this.ctx.moveTo(first.x, first.y);

    for (let i = 1; i < points.length; i++) {
      const pt = this.worldToScreen(points[i]);
      this.ctx.lineTo(pt.x, pt.y);
    }

    this.ctx.strokeStyle = stroke.color;
    this.ctx.lineWidth = stroke.thickness;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.globalAlpha = stroke.brushSettings?.opacity ?? 1;
    this.ctx.stroke();
    this.ctx.globalAlpha = 1;
  }

  worldToScreen(point: Point): { x: number; y: number } {
    return worldToScreen(point, this.viewState, this.width, this.height);
  }

  screenToWorld(x: number, y: number): Point {
    return screenToWorld(x, y, this.viewState, this.width, this.height);
  }
}

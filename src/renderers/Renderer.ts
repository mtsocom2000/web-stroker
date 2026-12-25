import type { Point, Stroke } from '../types';

export interface Renderer {
  initialize(container: HTMLElement): void;
  dispose(): void;
  resize(): void;
  render(): void;
  setViewState(zoom: number, panX: number, panY: number): void;
  setStrokes(strokes: Stroke[]): void;
  addStroke(stroke: Stroke): void;
  removeStroke(strokeId: string): void;
  clearStrokes(): void;
  worldToScreen(point: Point): { x: number; y: number };
  screenToWorld(x: number, y: number): Point;
}

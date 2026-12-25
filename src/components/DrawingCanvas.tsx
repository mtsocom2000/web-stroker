import { useEffect, useRef, useState, useCallback } from 'react';
import { useDrawingStore } from '../store';
import { Canvas2DRenderer } from '../renderers';
import { useArtisticDrawing } from '../hooks/useArtisticDrawing';
import { worldToScreen as worldToScreenUtil, screenToWorld as screenToWorldUtil } from '../utils/coordinates';
import type { Point } from '../types';
import './DrawingCanvas.css';

export const DrawingCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Canvas2DRenderer | null>(null);

  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  const store = useDrawingStore();

  const worldToScreen = useCallback((point: Point) => {
    const container = containerRef.current;
    const width = container?.clientWidth ?? window.innerWidth;
    const height = container?.clientHeight ?? window.innerHeight;
    return worldToScreenUtil(point, { zoom: store.zoom, panX: store.panX, panY: store.panY }, width, height);
  }, [store.zoom, store.panX, store.panY]);

  const screenToWorld = useCallback((sx: number, sy: number): Point => {
    const container = containerRef.current;
    const width = container?.clientWidth ?? window.innerWidth;
    const height = container?.clientHeight ?? window.innerHeight;
    return screenToWorldUtil(sx, sy, { zoom: store.zoom, panX: store.panX, panY: store.panY }, width, height);
  }, [store.zoom, store.panX, store.panY]);

  const { isDrawing, currentPoints, handleArtisticDown, handleArtisticMove, handleArtisticUp } = useArtisticDrawing({
    screenToWorld,
    addStrokes: (strokes) => {
      strokes.forEach((stroke) => store.addStroke(stroke));
    },
  });

  // Initialize Canvas2DRenderer once
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const renderer = new Canvas2DRenderer();
    renderer.initialize(container);
    rendererRef.current = renderer;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = container.clientWidth * dpr;
      canvas.height = container.clientHeight * dpr;
      canvas.style.width = `${container.clientWidth}px`;
      canvas.style.height = `${container.clientHeight}px`;
      renderer.resize();
    };
    resize();
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Sync strokes and view state to renderer
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.setViewState(store.zoom, store.panX, store.panY);
    renderer.setStrokes(store.strokes);
    renderer.render();
  }, [store.zoom, store.panX, store.panY, store.strokes]);

  // Render live drawing preview on overlay canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    if (isDrawing && currentPoints.length > 0) {
      ctx.beginPath();
      const first = worldToScreen(currentPoints[0]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < currentPoints.length; i++) {
        const p = worldToScreen(currentPoints[i]);
        ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = store.currentColor;
      ctx.lineWidth = store.currentBrushSettings.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }, [isDrawing, currentPoints, worldToScreen, store.currentColor, store.currentBrushSettings.size]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      setIsPanning(true);
      setPanStart({ x: e.clientX, y: e.clientY });
      return;
    }
    handleArtisticDown(e);
  }, [handleArtisticDown]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (isPanning) {
      const dx = e.clientX - panStart.x;
      const dy = e.clientY - panStart.y;
      store.setPan(store.panX + dx / store.zoom, store.panY - dy / store.zoom);
      setPanStart({ x: e.clientX, y: e.clientY });
      return;
    }
    handleArtisticMove(e);
  }, [isPanning, panStart, store, handleArtisticMove]);

  const handleMouseUp = useCallback(() => {
    if (isPanning) {
      setIsPanning(false);
      return;
    }
    handleArtisticUp();
  }, [isPanning, handleArtisticUp]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.5, Math.min(5.0, store.zoom * zoomFactor));
    store.setZoom(newZoom);
  }, [store]);

  return (
    <div ref={containerRef} className={`drawing-canvas-container${isPanning ? ' panning' : ''}`}>
      <canvas
        ref={canvasRef}
        className="drawing-canvas"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
      />
    </div>
  );
};

import { useCallback, useRef, useState } from 'react';
import { useDrawingStore } from '../store';
import { smoothStrokeCatmullRom } from '../brush/curveSmoothing';
import { predictShapeWithDetails } from '../predict';
import type { Point, Stroke } from '../types';
import { generateId } from '../utils';

interface UseArtisticDrawingOptions {
  screenToWorld: (x: number, y: number) => Point;
  addStrokes: (strokes: Stroke[]) => void;
}

interface UseArtisticDrawingReturn {
  isDrawing: boolean;
  currentPoints: Point[];
  handleArtisticDown: (e: React.MouseEvent) => void;
  handleArtisticMove: (e: React.MouseEvent) => void;
  handleArtisticUp: () => void;
}

/**
 * Hook for analog/artistic freehand drawing.
 * Handles mouse trail tracking, stroke smoothing, and shape prediction.
 */
export function useArtisticDrawing(options: UseArtisticDrawingOptions): UseArtisticDrawingReturn {
  const store = useDrawingStore();
  const { screenToWorld, addStrokes } = options;

  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPoints, setCurrentPoints] = useState<Point[]>([]);

  const currentStrokeRef = useRef<Stroke | null>(null);
  const lastPointRef = useRef<Point | null>(null);

  const handleArtisticDown = useCallback((e: React.MouseEvent) => {
    const canvas = e.currentTarget as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const point = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);

    setIsDrawing(true);
    setCurrentPoints([point]);

    const timestamp = Date.now();

    currentStrokeRef.current = {
      id: generateId(),
      points: [{ ...point, timestamp }],
      smoothedPoints: [],
      color: store.currentColor,
      thickness: store.currentBrushSettings.size,
      timestamp,
      strokeType: 'artistic',
      brushType: store.artisticTool,
      brushSettings: {
        ...store.currentBrushSettings,
      },
    };

    lastPointRef.current = point;
  }, [screenToWorld, store.currentColor, store.currentBrushSettings, store.artisticTool]);

  const handleArtisticMove = useCallback((e: React.MouseEvent) => {
    if (!isDrawing || !currentStrokeRef.current) return;

    const canvas = e.currentTarget as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const point = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);

    if (lastPointRef.current) {
      const dx = point.x - lastPointRef.current.x;
      const dy = point.y - lastPointRef.current.y;
      const dist = Math.hypot(dx, dy);

      const minDist = 2 / store.zoom;
      if (dist < minDist) return;
    }

    const timestamp = Date.now();
    currentStrokeRef.current.points.push({ ...point, timestamp });
    setCurrentPoints(prev => [...prev, point]);
    lastPointRef.current = point;
  }, [isDrawing, screenToWorld, store.zoom]);

  const handleArtisticUp = useCallback(() => {
    if (!isDrawing || !currentStrokeRef.current) return;

    const stroke = currentStrokeRef.current;
    const rawPoints = stroke.points;

    if (store.strokeMode === 'original') {
      stroke.smoothedPoints = rawPoints;
      stroke.displayPoints = undefined;
      store.setLastStrokeOriginalData(null);
    } else if (store.strokeMode === 'smooth') {
      stroke.smoothedPoints = smoothStrokeCatmullRom(rawPoints);
      stroke.displayPoints = undefined;
      store.setLastStrokeOriginalData(null);
    } else if (store.strokeMode === 'predict') {
      stroke.smoothedPoints = smoothStrokeCatmullRom(rawPoints);
      const prediction = predictShapeWithDetails(rawPoints);
      if (prediction && prediction.shapeType !== 'unknown' && prediction.points.length >= 2) {
        stroke.displayPoints = prediction.points;
        store.setLastStrokeOriginalData({
          id: stroke.id,
          originalPoints: rawPoints,
          displayPoints: prediction.points,
        });
      } else {
        stroke.displayPoints = undefined;
        store.setLastStrokeOriginalData(null);
      }
    }

    addStrokes([stroke]);

    setIsDrawing(false);
    setCurrentPoints([]);
    currentStrokeRef.current = null;
    lastPointRef.current = null;
  }, [isDrawing, addStrokes, store]);

  return {
    isDrawing,
    currentPoints,
    handleArtisticDown,
    handleArtisticMove,
    handleArtisticUp,
  };
}

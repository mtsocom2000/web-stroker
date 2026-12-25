import { create } from 'zustand';
import type { Stroke, CanvasState, ArtisticTool, Point } from './types';
import type { BrushType, BrushSettings } from './brush/presets';

/** Stroke processing mode: original, smooth, or predict */
export type StrokeMode = 'original' | 'smooth' | 'predict';

interface DrawingState {
  // Artistic Tool
  artisticTool: ArtisticTool;
  setArtisticTool: (tool: ArtisticTool) => void;

  // Strokes
  strokes: Stroke[];
  addStroke: (stroke: Stroke) => void;
  addStrokesBatch: (strokes: Stroke[]) => void;
  removeStroke: (id: string) => void;
  updateStroke: (id: string, stroke: Stroke, skipHistory?: boolean) => void;
  updateStrokes: (strokes: { id: string; stroke: Stroke }[]) => void;
  updateStrokePoints: (id: string, points: Point[]) => void;
  clearStrokes: () => void;

  // Selection
  selectedStrokeIds: string[];
  setSelectedStrokeIds: (ids: string[]) => void;
  addToSelection: (id: string) => void;
  removeFromSelection: (id: string) => void;
  toggleSelection: (id: string) => void;
  clearSelection: () => void;

  // Canvas settings
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  panX: number;
  panY: number;
  setZoom: (zoom: number) => void;
  setPan: (panX: number, panY: number) => void;

  // Drawing properties
  currentColor: string;
  currentThickness: number;
  setColor: (color: string) => void;
  setThickness: (thickness: number) => void;

  // Stroke mode: original, smooth, or predict
  strokeMode: StrokeMode;
  setStrokeMode: (mode: StrokeMode) => void;

  // Brush System
  currentBrushType: BrushType;
  currentBrushSettings: BrushSettings;
  setBrushType: (type: BrushType) => void;
  setBrushSize: (size: number) => void;
  setBrushOpacity: (opacity: number) => void;
  setBrushHardness: (hardness: number) => void;

  // Undo/Redo
  history: CanvasState[];
  historyIndex: number;
  pushHistory: (state: CanvasState) => void;
  undo: () => void;
  redo: () => void;

  // Animation Replay State
  isAnimationReplay: boolean;
  setAnimationReplay: (enabled: boolean) => void;

  // Undo Predict - restore last predicted stroke to original points
  lastStrokeOriginalData: {
    id: string;
    originalPoints: Point[];
    simplifiedPoints?: Point[];
    displayPoints?: Point[];
  } | null;
  setLastStrokeOriginalData: (
    data: {
      id: string;
      originalPoints: Point[];
      simplifiedPoints?: Point[];
      displayPoints?: Point[];
    } | null
  ) => void;
  undoLastPredict: () => boolean;
}

export const useDrawingStore = create<DrawingState>((set) => {
  const initialCanvasState: CanvasState = {
    strokes: [],
    canvasWidth: 100,
    canvasHeight: 100,
    zoom: 1,
    panX: 0,
    panY: 0,
    strokeMode: 'smooth',
  };

  const defaultBrushSettings: BrushSettings = {
    type: 'pencil',
    size: 2,
    opacity: 0.9,
    pressure: false,
    hardness: 0.95,
    spacing: 0.3,
    curvatureAdaptation: false,
  };

  return {
    // Artistic Tool
    artisticTool: 'pencil',
    setArtisticTool: (tool) => set({ artisticTool: tool }),

    strokes: [],
    canvasWidth: 100,
    canvasHeight: 100,
    zoom: 1,
    panX: 0,
    panY: 0,
    currentColor: '#000000',
    currentThickness: 2,
    strokeMode: 'smooth',
    selectedStrokeIds: [],
    history: [initialCanvasState],
    historyIndex: 0,

    currentBrushType: 'pencil',
    currentBrushSettings: defaultBrushSettings,

    // Undo Predict state
    lastStrokeOriginalData: null,
    setLastStrokeOriginalData: (data) => set({ lastStrokeOriginalData: data }),
    undoLastPredict: () => {
      let success = false;
      set((state) => {
        if (!state.lastStrokeOriginalData) {
          return state;
        }

        const { id, originalPoints } = state.lastStrokeOriginalData;
        const strokeIndex = state.strokes.findIndex((s) => s.id === id);

        if (strokeIndex === -1) {
          return { ...state, lastStrokeOriginalData: null };
        }

        const stroke = state.strokes[strokeIndex];
        const updatedStroke: Stroke = {
          ...stroke,
          points: originalPoints,
          smoothedPoints: originalPoints,
          displayPoints: undefined,
          cornerPoints: undefined,
          cornerIndices: undefined,
          segments: undefined,
        };

        const newStrokes = [...state.strokes];
        newStrokes[strokeIndex] = updatedStroke;

        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: newStrokes,
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });

        success = true;
        return {
          strokes: newStrokes,
          history: newHistory,
          historyIndex: newHistory.length - 1,
          lastStrokeOriginalData: null,
        };
      });
      return success;
    },

    // Stroke operations
    addStroke: (stroke) =>
      set((state) => {
        const newStrokes = [...state.strokes, stroke];
        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: newStrokes,
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });
        return {
          strokes: newStrokes,
          selectedStrokeIds: [],
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    removeStroke: (id) =>
      set((state) => {
        const newStrokes = state.strokes.filter((s) => s.id !== id);
        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: newStrokes,
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });
        return {
          strokes: newStrokes,
          selectedStrokeIds: state.selectedStrokeIds.filter((sid) => sid !== id),
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    updateStroke: (id, stroke, skipHistory: boolean = false) =>
      set((state) => {
        const newStrokes = state.strokes.map((s) => (s.id === id ? stroke : s));

        if (skipHistory) {
          return { strokes: newStrokes };
        }

        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: newStrokes,
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });
        return {
          strokes: newStrokes,
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    updateStrokePoints: (id: string, points: Point[]) =>
      set((state) => {
        const strokeIndex = state.strokes.findIndex((s) => s.id === id);
        if (strokeIndex === -1) return state;

        const newStrokes = [...state.strokes];
        newStrokes[strokeIndex] = {
          ...newStrokes[strokeIndex],
          points: [...points],
          smoothedPoints: [...points],
          displayPoints: [...points],
        };

        return { strokes: newStrokes };
      }),

    clearStrokes: () =>
      set((state) => {
        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: [],
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });
        return {
          strokes: [],
          selectedStrokeIds: [],
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    addStrokesBatch: (strokes: Stroke[]) =>
      set((state) => {
        if (strokes.length === 0) return state;

        const newStrokes = [...state.strokes, ...strokes];
        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: newStrokes,
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });
        return {
          strokes: newStrokes,
          selectedStrokeIds: [],
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    // Selection operations
    setSelectedStrokeIds: (ids) => set({ selectedStrokeIds: ids }),

    addToSelection: (id) =>
      set((state) => ({
        selectedStrokeIds: state.selectedStrokeIds.includes(id)
          ? state.selectedStrokeIds
          : [...state.selectedStrokeIds, id],
      })),

    removeFromSelection: (id) =>
      set((state) => ({
        selectedStrokeIds: state.selectedStrokeIds.filter((sid) => sid !== id),
      })),

    toggleSelection: (id) =>
      set((state) => ({
        selectedStrokeIds: state.selectedStrokeIds.includes(id)
          ? state.selectedStrokeIds.filter((sid) => sid !== id)
          : [...state.selectedStrokeIds, id],
      })),

    clearSelection: () => set({ selectedStrokeIds: [] }),

    updateStrokes: (updates) =>
      set((state) => {
        const newStrokes = state.strokes.map((s) => {
          const update = updates.find((u) => u.id === s.id);
          return update ? update.stroke : s;
        });
        const newHistory = state.history.slice(0, state.historyIndex + 1);
        newHistory.push({
          strokes: newStrokes,
          canvasWidth: state.canvasWidth,
          canvasHeight: state.canvasHeight,
          zoom: state.zoom,
          panX: state.panX,
          panY: state.panY,
        });
        return {
          strokes: newStrokes,
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    // Canvas operations
    setZoom: (zoom) =>
      set(() => {
        const clampedZoom = Math.max(0.5, Math.min(5, zoom));
        return { zoom: clampedZoom };
      }),

    setPan: (panX, panY) => set({ panX, panY }),

    setStrokeMode: (mode) => set({ strokeMode: mode }),

    // Brush System
    setBrushType: (type) => {
      const presets: Record<BrushType, BrushSettings> = {
        pencil: { type: 'pencil', size: 2, opacity: 0.9, pressure: false, hardness: 0.95, spacing: 0.3, curvatureAdaptation: false },
        pen: { type: 'pen', size: 1.5, opacity: 0.85, pressure: true, hardness: 0.8, spacing: 0.2, curvatureAdaptation: true },
        brush: { type: 'brush', size: 8, opacity: 0.4, pressure: true, hardness: 0.3, spacing: 0.15, curvatureAdaptation: true },
        ballpen: { type: 'ballpen', size: 1, opacity: 0.7, pressure: false, hardness: 0.6, spacing: 0.25, curvatureAdaptation: false },
      };
      set({
        currentBrushType: type,
        currentBrushSettings: presets[type],
      });
    },
    setBrushSize: (size) =>
      set((state) => ({
        currentBrushSettings: { ...state.currentBrushSettings, size },
      })),
    setBrushOpacity: (opacity) =>
      set((state) => ({
        currentBrushSettings: { ...state.currentBrushSettings, opacity },
      })),
    setBrushHardness: (hardness) =>
      set((state) => ({
        currentBrushSettings: { ...state.currentBrushSettings, hardness },
      })),

    // Drawing properties
    setColor: (color) => set({ currentColor: color }),
    setThickness: (thickness) => set({ currentThickness: thickness }),

    // History
    pushHistory: (state) =>
      set((current) => {
        const newHistory = current.history.slice(0, current.historyIndex + 1);
        newHistory.push(state);
        return {
          history: newHistory,
          historyIndex: newHistory.length - 1,
        };
      }),

    undo: () =>
      set((state) => {
        if (state.historyIndex > 0) {
          const previousState = state.history[state.historyIndex - 1];
          return {
            strokes: previousState.strokes,
            canvasWidth: previousState.canvasWidth,
            canvasHeight: previousState.canvasHeight,
            zoom: previousState.zoom,
            panX: previousState.panX,
            panY: previousState.panY,
            strokeMode: previousState.strokeMode ?? state.strokeMode,
            historyIndex: state.historyIndex - 1,
          };
        }
        return state;
      }),

    redo: () =>
      set((state) => {
        if (state.historyIndex < state.history.length - 1) {
          const nextState = state.history[state.historyIndex + 1];
          return {
            strokes: nextState.strokes,
            canvasWidth: nextState.canvasWidth,
            canvasHeight: nextState.canvasHeight,
            zoom: nextState.zoom,
            panX: nextState.panX,
            panY: nextState.panY,
            strokeMode: nextState.strokeMode ?? state.strokeMode,
            historyIndex: state.historyIndex + 1,
          };
        }
        return state;
      }),

    // Animation Replay
    isAnimationReplay: false,
    setAnimationReplay: (enabled) => set({ isAnimationReplay: enabled }),
  };
});

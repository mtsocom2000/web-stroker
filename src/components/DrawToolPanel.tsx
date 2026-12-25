import { useState, useCallback, useEffect, useRef } from 'react';
import { useDrawingStore } from '../store';
import type { ArtisticTool } from '../types';
import './DrawToolPanel.css';

const STORAGE_KEY = 'webstroker-drawtool-panel-position';

interface Position {
  x: number;
  y: number;
}

const ARTISTIC_ICONS: Record<ArtisticTool, string> = {
  pencil: '✏️',
  pen: '🖊️',
  brush: '🖌️',
  ballpen: '🖋️',
  eraser: '🧹',
};

const ARTISTIC_LABELS: Record<ArtisticTool, string> = {
  pencil: 'Pencil',
  pen: 'Pen',
  brush: 'Brush',
  ballpen: 'Ball Pen',
  eraser: 'Eraser',
};

const ARTISTIC_TOOLS: ArtisticTool[] = ['pencil', 'pen', 'brush', 'ballpen', 'eraser'];

export const DrawToolPanel: React.FC = () => {
  const store = useDrawingStore();
  const panelRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState<Position>({ x: 0, y: 0 });
  const [position, setPosition] = useState<Position>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return { x: 20, y: 140 };
      }
    }
    return { x: 20, y: 140 };
  });

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('drawtool-panel-header')) {
      setIsDragging(true);
      setDragOffset({
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      });
    }
  }, [position]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (isDragging) {
      setPosition({
        x: e.clientX - dragOffset.x,
        y: e.clientY - dragOffset.y,
      });
    }
  }, [isDragging, dragOffset]);

  const handleMouseUp = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(position));
    }
  }, [isDragging, position]);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  return (
    <div
      ref={panelRef}
      className="drawtool-panel"
      style={{
        left: position.x,
        top: position.y,
      }}
      onMouseDown={handleMouseDown}
    >
      <div className="drawtool-panel-header">
        Tools
      </div>
      <div className="drawtool-panel-body">
        <div className="drawtool-tool-selector">
          {ARTISTIC_TOOLS.map((tool) => (
            <button
              key={tool}
              className={`drawtool-tool-btn ${store.artisticTool === tool ? 'active' : ''}`}
              onClick={() => store.setArtisticTool(tool)}
              title={ARTISTIC_LABELS[tool]}
            >
              <span className="drawtool-tool-icon">{ARTISTIC_ICONS[tool]}</span>
              <span className="drawtool-tool-label">{ARTISTIC_LABELS[tool]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

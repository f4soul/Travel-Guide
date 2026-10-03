import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';

interface ImageLightboxProps {
  src: string;
  alt?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ src, alt, onClose }) => {
  useScrollLock(true);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const posStartRef = useRef({ x: 0, y: 0 });
  const lastTapRef = useRef<number>(0);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const handleZoomIn = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    vibrate(10);
    setScale((prev) => Math.min(prev + 0.75, 4));
  };

  const handleZoomOut = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    vibrate(10);
    setScale((prev) => {
      const next = Math.max(prev - 0.75, 1);
      if (next === 1) setPosition({ x: 0, y: 0 });
      return next;
    });
  };

  const handleReset = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    vibrate(10);
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  // Double tap to zoom toggle
  const handleDoubleTap = (e: React.MouseEvent | React.TouchEvent) => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      e.stopPropagation();
      vibrate(15);
      if (scale > 1) {
        setScale(1);
        setPosition({ x: 0, y: 0 });
      } else {
        setScale(2.5);
      }
    }
    lastTapRef.current = now;
  };

  // Drag handling when zoomed
  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    posStartRef.current = { ...position };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || scale <= 1) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPosition({
      x: posStartRef.current.x + dx,
      y: posStartRef.current.y + dy,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Touch drag handling
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && scale > 1) {
      setIsDragging(true);
      dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      posStartRef.current = { ...position };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isDragging && e.touches.length === 1 && scale > 1) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setPosition({
        x: posStartRef.current.x + dx,
        y: posStartRef.current.y + dy,
      });
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  return createPortal(
    <div
      data-modal-layer="true"
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр изображения"
      className="fixed inset-0 z-[9999] bg-black/95 backdrop-blur-xs flex items-center justify-center select-none overflow-hidden pointer-events-auto"
      onClick={() => {
        if (scale === 1) onClose();
      }}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Floating Controls Bar */}
      <div 
        className="absolute top-[max(1rem,env(safe-area-inset-top,1rem))] left-4 right-4 z-[10000] flex items-center justify-between pointer-events-none"
      >
        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5 p-1 bg-black/60 backdrop-blur-md border border-white/15 rounded-full shadow-2xl pointer-events-auto">
          <button
            type="button"
            onClick={handleZoomIn}
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            title="Приблизить"
            aria-label="Приблизить"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            title="Отдалить"
            aria-label="Отдалить"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          {scale !== 1 && (
            <button
              type="button"
              onClick={handleReset}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer text-xs font-semibold"
              title="Сбросить масштаб"
              aria-label="Сбросить масштаб"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <span className="text-[11px] font-mono text-white/60 px-2 select-none">
            {Math.round(scale * 100)}%
          </span>
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            vibrate(10);
            onClose();
          }}
          className="w-10 h-10 rounded-full flex items-center justify-center text-white/90 hover:text-white bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/15 shadow-2xl active:scale-95 transition-all cursor-pointer pointer-events-auto"
          aria-label="Закрыть"
          title="Закрыть (Esc)"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Centered Image Container */}
      <div
        className="w-full h-full flex items-center justify-center p-3 sm:p-6 cursor-default"
        onClick={(e) => {
          if (scale > 1) {
            e.stopPropagation();
          }
        }}
      >
        <img
          src={src}
          alt={alt || 'Увеличенное изображение'}
          draggable={false}
          onClick={handleDoubleTap}
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{
            transform: `translate3d(${position.x}px, ${position.y}px, 0) scale(${scale})`,
            transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.2, 0, 0, 1)',
            cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
            maxHeight: '90vh',
            maxWidth: '92vw',
          }}
          className="object-contain select-none rounded-lg shadow-2xl will-change-transform transform-gpu"
        />
      </div>

      {/* Bottom Hint */}
      <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom,1rem))] left-1/2 -translate-x-1/2 pointer-events-none text-[11px] text-white/50 bg-black/40 backdrop-blur-sm px-3 py-1 rounded-full border border-white/10 font-medium tracking-wide">
        {scale > 1 ? 'Перетаскивайте для навигации · Двойной клик для сброса' : 'Двойной клик или кнопки сверху для зума'}
      </div>
    </div>,
    document.body
  );
};

import React, { useState, useRef, useEffect, useCallback, Fragment } from 'react';
import { Dialog, DialogPanel } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ZoomIn, ZoomOut, RotateCcw, Download } from 'lucide-react';
import { CompassLoader } from './CompassLoader';
import { useScrollLock } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';
import { backdropFade } from '../../lib/motionPresets';

interface ImageLightboxProps {
  src: string;
  alt?: string;
  isOpen?: boolean;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 10;

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ src, alt, isOpen = true, onClose }) => {
  useScrollLock(isOpen);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageObjRef = useRef<HTMLImageElement | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  // Transform states
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isGesturing, setIsGesturing] = useState(false);

  // Mutable refs for high-frequency rendering loop
  const stateRef = useRef({
    scale: 1,
    offset: { x: 0, y: 0 },
    containerWidth: 0,
    containerHeight: 0,
    imgWidth: 0,
    imgHeight: 0,
    baseScale: 1,
  });

  // Touch tracking ref
  const touchesRef = useRef<{
    startDist: number;
    startScale: number;
    startOffset: { x: number; y: number };
    startMidPoint: { x: number; y: number };
    lastTouch: { x: number; y: number };
    lastTapTime: number;
  }>({
    startDist: 0,
    startScale: 1,
    startOffset: { x: 0, y: 0 },
    startMidPoint: { x: 0, y: 0 },
    lastTouch: { x: 0, y: 0 },
    lastTapTime: 0,
  });

  // Mouse dragging tracking ref
  const mouseDragRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    initialOffset: { x: number; y: number };
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    initialOffset: { x: 0, y: 0 },
  });

  // Update bounds clamping for pan offset
  const clampOffset = useCallback((x: number, y: number, currentScale: number) => {
    const { containerWidth, containerHeight, imgWidth, imgHeight, baseScale } = stateRef.current;
    if (currentScale <= 1 || !containerWidth || !containerHeight || !imgWidth || !imgHeight) {
      return { x: 0, y: 0 };
    }

    const currentW = imgWidth * baseScale * currentScale;
    const currentH = imgHeight * baseScale * currentScale;

    const maxOffsetX = currentW > containerWidth ? (currentW - containerWidth) / 2 : 0;
    const maxOffsetY = currentH > containerHeight ? (currentH - containerHeight) / 2 : 0;

    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, x)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, y)),
    };
  }, []);

  // Sync ref values with state
  useEffect(() => {
    stateRef.current.scale = scale;
    stateRef.current.offset = offset;
  }, [scale, offset]);

  // Dedicated Render function (Hardware-accelerated Ultra-HD Canvas)
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imageObjRef.current;
    if (!canvas || !img || !img.complete || img.naturalWidth === 0) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const { containerWidth, containerHeight, imgWidth, imgHeight, scale: currentScale, offset: currentOffset } = stateRef.current;
    if (!containerWidth || !containerHeight || !imgWidth || !imgHeight) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3); // High-DPI Retina support

    // Ensure canvas internal resolution matches display * DPR
    if (canvas.width !== Math.round(containerWidth * dpr) || canvas.height !== Math.round(containerHeight * dpr)) {
      canvas.width = Math.round(containerWidth * dpr);
      canvas.height = Math.round(containerHeight * dpr);
    }

    // Clear background
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Apply high-quality image smoothing for ultra-crisp sampling from full-res source
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Map screen coordinates with DPR
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const baseScale = Math.min(containerWidth / imgWidth, containerHeight / imgHeight);
    stateRef.current.baseScale = baseScale;

    ctx.save();
    // Center of container + Pan Offset
    ctx.translate(containerWidth / 2 + currentOffset.x, containerHeight / 2 + currentOffset.y);
    // Zoom scale from original natural resolution
    ctx.scale(baseScale * currentScale, baseScale * currentScale);
    // Draw original raw image centered at (0, 0)
    ctx.drawImage(img, -imgWidth / 2, -imgHeight / 2, imgWidth, imgHeight);
    ctx.restore();
  }, []);

  // Update canvas size and re-render on resize
  useEffect(() => {
    const updateSize = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      stateRef.current.containerWidth = rect.width;
      stateRef.current.containerHeight = rect.height;
      renderCanvas();
    };

    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [renderCanvas]);

  // Load Image Object in background
  useEffect(() => {
    setIsLoading(true);
    setHasError(false);

    const img = new Image();
    img.src = src;

    img.onload = () => {
      imageObjRef.current = img;
      stateRef.current.imgWidth = img.naturalWidth;
      stateRef.current.imgHeight = img.naturalHeight;
      setIsLoading(false);

      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        stateRef.current.containerWidth = rect.width;
        stateRef.current.containerHeight = rect.height;
      }
      requestAnimationFrame(renderCanvas);
    };

    img.onerror = () => {
      setIsLoading(false);
      setHasError(true);
    };

    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [src, renderCanvas]);

  // Trigger re-render whenever transform changes
  useEffect(() => {
    renderCanvas();
  }, [scale, offset, renderCanvas]);

  // Keyboard Escape listener — активен ТОЛЬКО при открытом лайтбоксе.
  // Без гейта capture-фаза глотала Escape у всей панели: при смонтированном-закрытом
  // лайтбоксе (NotesPanel держит его постоянно) ни панель, ни модалки не закрывались по Escape.
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  // Touch event handlers for Pinch-to-zoom and Pan
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      // 2 fingers -> Pinch to zoom
      setIsGesturing(true);
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      const midPoint = {
        x: (t1.clientX + t2.clientX) / 2,
        y: (t1.clientY + t2.clientY) / 2,
      };

      touchesRef.current.startDist = dist;
      touchesRef.current.startScale = scale;
      touchesRef.current.startOffset = { ...offset };
      touchesRef.current.startMidPoint = midPoint;
    } else if (e.touches.length === 1) {
      // 1 finger -> Drag if zoomed, or detect double tap
      const t = e.touches[0];
      const now = Date.now();
      const timeDiff = now - touchesRef.current.lastTapTime;

      if (timeDiff < 300) {
        // Double tap: toggle zoom between 1x and 3x (preventDefault убран: React вешает
        // touchstart как passive — no-op; блокировка нативных жестов = touch-none на контейнере)
        vibrate(12);
        if (scale > 1.2) {
          setScale(1);
          setOffset({ x: 0, y: 0 });
        } else {
          const targetScale = 3;
          const cw = stateRef.current.containerWidth;
          const ch = stateRef.current.containerHeight;
          const tapX = t.clientX - cw / 2;
          const tapY = t.clientY - ch / 2;
          const newOffset = clampOffset(-tapX * (targetScale - 1), -tapY * (targetScale - 1), targetScale);

          setScale(targetScale);
          setOffset(newOffset);
        }
        touchesRef.current.lastTapTime = 0;
        return;
      }

      touchesRef.current.lastTapTime = now;
      if (scale > 1) {
        setIsGesturing(true);
        touchesRef.current.lastTouch = { x: t.clientX, y: t.clientY };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    // БЕЗ e.preventDefault(): React 17+ вешает touchmove на корень как passive — вызов
    // игнорируется и даёт warning в консоли. Нативную прокрутку/зум блокирует
    // CSS touch-action: none на контейнере (класс touch-none).
    if (e.touches.length === 2) {
      // Pinching with gesture anchor at finger midpoint
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      const factor = dist / (touchesRef.current.startDist || 1);
      const targetScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, touchesRef.current.startScale * factor));

      const cw = stateRef.current.containerWidth;
      const ch = stateRef.current.containerHeight;
      const midX = touchesRef.current.startMidPoint.x - cw / 2;
      const midY = touchesRef.current.startMidPoint.y - ch / 2;

      const scaleRatio = targetScale / touchesRef.current.startScale;
      const newOffsetX = midX - (midX - touchesRef.current.startOffset.x) * scaleRatio;
      const newOffsetY = midY - (midY - touchesRef.current.startOffset.y) * scaleRatio;

      const clamped = clampOffset(newOffsetX, newOffsetY, targetScale);
      setScale(targetScale);
      setOffset(clamped);
    } else if (e.touches.length === 1 && scale > 1) {
      // Panning while zoomed
      const t = e.touches[0];
      const dx = t.clientX - touchesRef.current.lastTouch.x;
      const dy = t.clientY - touchesRef.current.lastTouch.y;
      touchesRef.current.lastTouch = { x: t.clientX, y: t.clientY };

      setOffset((prev) => clampOffset(prev.x + dx, prev.y + dy, scale));
    }
  };

  const handleTouchEnd = () => {
    setIsGesturing(false);
    if (scale <= 1) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    }
  };

  // Mouse wheel zoom — без e.preventDefault(): React вешает wheel как passive (no-op + warning).
  // Скролл страницы под лайтбоксом уже заблокирован useScrollLock.
  const handleWheel = (e: React.WheelEvent) => {
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor));

    if (newScale <= 1) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const mouseX = e.clientX - rect.left - rect.width / 2;
      const mouseY = e.clientY - rect.top - rect.height / 2;
      const scaleRatio = newScale / scale;
      const newX = mouseX - (mouseX - offset.x) * scaleRatio;
      const newY = mouseY - (mouseY - offset.y) * scaleRatio;
      setScale(newScale);
      setOffset(clampOffset(newX, newY, newScale));
    } else {
      setScale(newScale);
      setOffset((prev) => clampOffset(prev.x, prev.y, newScale));
    }
  };

  // Desktop Mouse Drag to Pan
  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale > 1 && e.button === 0) {
      e.preventDefault();
      mouseDragRef.current.isDragging = true;
      mouseDragRef.current.startX = e.clientX;
      mouseDragRef.current.startY = e.clientY;
      mouseDragRef.current.initialOffset = { ...offset };
      setIsGesturing(true);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (mouseDragRef.current.isDragging && scale > 1) {
      e.preventDefault();
      const dx = e.clientX - mouseDragRef.current.startX;
      const dy = e.clientY - mouseDragRef.current.startY;
      setOffset(
        clampOffset(
          mouseDragRef.current.initialOffset.x + dx,
          mouseDragRef.current.initialOffset.y + dy,
          scale
        )
      );
    }
  };

  const handleMouseUp = () => {
    if (mouseDragRef.current.isDragging) {
      mouseDragRef.current.isDragging = false;
      setIsGesturing(false);
    }
  };

  // Zoom Button Controls
  const handleZoomIn = (e: React.MouseEvent) => {
    e.stopPropagation();
    vibrate(8);
    const newScale = Math.min(MAX_SCALE, scale * 1.5);
    setScale(newScale);
    setOffset((prev) => clampOffset(prev.x * 1.5, prev.y * 1.5, newScale));
  };

  const handleZoomOut = (e: React.MouseEvent) => {
    e.stopPropagation();
    vibrate(8);
    const newScale = Math.max(MIN_SCALE, scale / 1.5);
    setScale(newScale);
    if (newScale <= 1) {
      setOffset({ x: 0, y: 0 });
    } else {
      setOffset((prev) => clampOffset(prev.x / 1.5, prev.y / 1.5, newScale));
    }
  };

  const handleResetZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    vibrate(10);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  return (
    <AnimatePresence>
      {isOpen && !!src && (
        <Dialog as="div" className="relative z-[9999]" open={true} onClose={onClose} static>
          <DialogPanel as={Fragment}>
            <motion.div
              data-modal-layer="true"
              role="dialog"
              aria-modal="true"
              aria-label={alt || 'Просмотр фотографии'}
              {...backdropFade}
              className="fixed inset-0 z-[9999] bg-[#0a0a0c]/98 backdrop-blur-md flex items-center justify-center select-none overflow-hidden touch-none transform-gpu will-change-[transform,opacity]"
              onClick={() => {
                if (scale === 1 && !isGesturing) onClose();
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              {/* Top Header Controls */}
              <div className="absolute top-[max(1rem,env(safe-area-inset-top,1rem))] left-4 right-4 z-20 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Zoom % badge */}
          <div className="bg-black/70 backdrop-blur-md border border-white/15 px-3 py-1.5 rounded-full text-white/90 text-xs font-semibold tracking-wide shadow-lg">
            {Math.round(scale * 100)}%
          </div>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Download / Open original file in new tab */}
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            download
            className="p-2.5 text-white/80 hover:text-white bg-black/60 hover:bg-black/80 rounded-full transition-colors cursor-pointer border border-white/15 shadow-xl active:scale-95 flex items-center justify-center"
            title="Открыть или скачать оригинал"
            aria-label="Открыть оригинал"
            onClick={(e) => e.stopPropagation()}
          >
            <Download className="w-5 h-5 sm:w-5 sm:h-5" />
          </a>

          {/* Close button */}
          <button
            type="button"
            className="p-2.5 text-white/80 hover:text-white bg-black/60 hover:bg-black/80 rounded-full transition-colors cursor-pointer border border-white/15 shadow-xl active:scale-95"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Закрыть просмотр"
          >
            <X className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        </div>
      </div>

      {/* Main Interactive High-Resolution Canvas */}
      <div
        ref={containerRef}
        className={`w-full h-full flex items-center justify-center overflow-hidden touch-none relative ${
          scale > 1 ? (isGesturing ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {/* Loading Spinner */}
        {isLoading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white/70 gap-3">
            <CompassLoader size="lg" />
            <span className="text-xs font-medium tracking-wide">Загрузка изображения…</span>
          </div>
        )}

        {/* Error Fallback */}
        {hasError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-red-400 gap-2 p-4 text-center">
            <p className="text-sm font-semibold">Не удалось загрузить изображение</p>
            <p className="text-xs text-white/50">{src}</p>
          </div>
        )}

        {/* Ultra-HD Canvas */}
        <canvas
          ref={canvasRef}
          className="w-full h-full block touch-none pointer-events-none"
        />
      </div>

      {/* Bottom Floating Bar: Zoom Controls & Caption */}
      <div className="absolute bottom-[max(1rem,env(safe-area-inset-bottom,1rem))] left-4 right-4 z-20 flex flex-col items-center gap-2.5 pointer-events-none">
        {alt && (
          <span className="bg-black/70 backdrop-blur-md border border-white/15 text-white/90 text-xs sm:text-sm font-medium px-4 py-1.5 rounded-full shadow-lg max-w-md truncate text-center pointer-events-auto">
            {alt}
          </span>
        )}

        {/* Floating Zoom Controls Pill */}
        <div className="flex items-center gap-1 bg-black/75 backdrop-blur-md border border-white/15 p-1 rounded-full shadow-2xl pointer-events-auto text-white">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={scale <= MIN_SCALE}
            className="p-2 rounded-full hover:bg-white/15 active:scale-95 disabled:opacity-40 disabled:hover:bg-transparent transition-all cursor-pointer"
            title="Уменьшить"
            aria-label="Уменьшить"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleResetZoom}
            className="px-2.5 py-1 text-xs font-semibold hover:bg-white/15 active:scale-95 rounded-full transition-all cursor-pointer flex items-center gap-1"
            title="Сбросить масштаб"
            aria-label="Сбросить масштаб"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>1x</span>
          </button>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={scale >= MAX_SCALE}
            className="p-2 rounded-full hover:bg-white/15 active:scale-95 disabled:opacity-40 disabled:hover:bg-transparent transition-all cursor-pointer"
            title="Увеличить"
            aria-label="Увеличить"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>
            </motion.div>
          </DialogPanel>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

import React, { useEffect, useLayoutEffect, useState, useRef, useCallback, memo, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore, HeaderItem } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useMinimapMode } from '../../hooks/useIsDesktop';
import { getEffectiveScrollMetrics } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';
import { scrollToAndHighlight } from '../../lib/scroll';
import { ArrowUpDown } from 'lucide-react';

export interface MarkerPosition extends HeaderItem {
  percentage: number;
  offsetTop: number;
}

export interface MinimapGeometry {
  documentHeight: number;
  viewportHeight: number;
  scrollTop: number;
  markerPositions: MarkerPosition[];
}

interface MarkersLayerProps {
  positions: MarkerPosition[];
  bookmarks: any[];
  onBookmarkClick?: (sectionId: string) => void;
  onMarkerSelect?: (id: string) => void;
}

const MarkersLayer = memo(function MarkersLayer({
  positions,
  bookmarks,
  onBookmarkClick,
  onMarkerSelect,
}: MarkersLayerProps) {
  const bookmarkedIds = useMemo(() => {
    const s = new Set<string>();
    bookmarks.forEach((b) => {
      if (b?.sectionId) s.add(String(b.sectionId));
      if (b?.id) s.add(String(b.id).split('_')[0]);
    });
    return s;
  }, [bookmarks]);

  const visibleMarkers = positions.filter(
    (m) => m.level <= 2 || bookmarkedIds.has(m.id)
  );

  return (
    <div className="minimap-markers">
      {visibleMarkers.map((marker) => {
        const levelClass = marker.level === 1 ? 'h1' : `h${marker.level}`;
        const isBookmarked = bookmarkedIds.has(marker.id) || bookmarks.some(
          (b) =>
            b.sectionId === marker.id ||
            b.id === marker.id ||
            (b.id && b.id.startsWith(marker.id + '_'))
        );
        const bookmarkedClass = isBookmarked ? 'bookmarked' : '';
        return (
          <div
            key={marker.id}
            className={`minimap-marker ${levelClass} ${bookmarkedClass} ${!onMarkerSelect ? 'pointer-events-none' : ''}`}
            style={{ top: `${marker.percentage}%` }}
            title={onMarkerSelect ? (isBookmarked ? `Закладка: «${marker.title}» (нажмите для перехода)` : marker.title) : undefined}
            onPointerDown={onMarkerSelect ? (e) => {
              if (e.pointerType === 'touch') return;
              e.stopPropagation();
              onMarkerSelect(marker.id);
            } : undefined}
            onClick={onBookmarkClick && isBookmarked ? (e) => {
              if ((e.nativeEvent as PointerEvent)?.pointerType === 'touch') return;
              e.stopPropagation();
              onBookmarkClick(marker.id);
            } : undefined}
          />
        );
      })}
    </div>
  );
});

interface MobileUnifiedNavigatorProps {
  progressFraction: number;
  isScrolledVisible: boolean;
  activeTitle: string | null;
  markerPositions: MarkerPosition[];
  bookmarks: any[];
  onScrubStart: () => void;
  onScrubMove: (fraction: number) => void;
  onScrubEnd: () => void;
}

const MobileUnifiedNavigator = memo(function MobileUnifiedNavigator({
  progressFraction,
  isScrolledVisible,
  activeTitle,
  markerPositions,
  bookmarks,
  onScrubStart,
  onScrubMove,
  onScrubEnd,
}: MobileUnifiedNavigatorProps) {
  const [isDragging, setIsDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const usableTrackRef = useRef<HTMLDivElement>(null);
  const pillWrapperRef = useRef<HTMLDivElement>(null);
  const pillBoxRef = useRef<HTMLDivElement>(null);
  const percentSpanRef = useRef<HTMLSpanElement>(null);

  const pillHeight = 32;
  const isVisible = isScrolledVisible || isDragging;
  const clampedFraction = Math.max(0, Math.min(1, progressFraction));
  const currentPercent = Math.min(100, Math.max(0, Math.round(clampedFraction * 100)));

  const progressFractionRef = useRef<number>(clampedFraction);
  if (!isDragging) {
    progressFractionRef.current = clampedFraction;
  }
  // Зеркало для нативных обработчиков: позволяет эффекту не зависеть от clampedFraction
  // (иначе touchstart-листенер переаттачится на каждом кадре скролла и может не переехать на новый DOM-узел)
  const clampedFractionRef = useRef<number>(clampedFraction);
  clampedFractionRef.current = clampedFraction;

  const onScrubMoveRef = useRef(onScrubMove);
  onScrubMoveRef.current = onScrubMove;
  const onScrubEndRef = useRef(onScrubEnd);
  onScrubEndRef.current = onScrubEnd;

  interface DragSession {
    type: 'touch' | 'pointer';
    id: number;
    startY: number;
    startFrac: number;
    trackHeight: number;
    cleanupListeners: () => void;
  }

  const dragSessionRef = useRef<DragSession | null>(null);
  const lastDragEndTimeRef = useRef<number>(0);

  // Bulletproof measurement of usable track travel distance
  const getUsableTrackHeight = useCallback((): number => {
    if (usableTrackRef.current) {
      const rect = usableTrackRef.current.getBoundingClientRect();
      if (rect.height > 100) return rect.height;
    }
    if (trackRef.current) {
      const rect = trackRef.current.getBoundingClientRect();
      if (rect.height > 100) return Math.max(100, rect.height - pillHeight);
    }
    return Math.max(120, window.innerHeight - 240);
  }, []);

  const calculateFracFromDelta = useCallback((currentClientY: number): number => {
    if (!dragSessionRef.current) return progressFractionRef.current;
    const { startY, startFrac, trackHeight } = dragSessionRef.current;
    const deltaY = currentClientY - startY;
    const deltaFrac = deltaY / trackHeight;
    return Math.max(0, Math.min(1, startFrac + deltaFrac));
  }, []);

  const applyFraction = useCallback((frac: number) => {
    progressFractionRef.current = frac;
    // Instant 1:1 direct DOM updates for pill position, percentage text, and top reading progress bar
    if (pillWrapperRef.current) {
      pillWrapperRef.current.style.top = `${frac * 100}%`;
    }
    if (percentSpanRef.current) {
      percentSpanRef.current.textContent = `${Math.round(frac * 100)}%`;
    }
    window.dispatchEvent(
      new CustomEvent('nomadic:scrub-progress', { detail: { fraction: frac } })
    );
    onScrubMoveRef.current(frac);
  }, []);

  const finishDrag = useCallback(() => {
    if (!dragSessionRef.current) return;
    const session = dragSessionRef.current;
    lastDragEndTimeRef.current = performance.now();
    dragSessionRef.current = null;
    session.cleanupListeners();
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    setIsDragging(false);
    onScrubEndRef.current();
  }, []);

  // Ensure window listeners are cleaned up if component unmounts mid-drag
  useEffect(() => {
    return () => {
      if (dragSessionRef.current) {
        finishDrag();
      }
    };
  }, [finishDrag]);

  // Synchronize DOM elements when not dragging so external navigation (e.g. from bookmarks)
  // updates the pill percentage and position immediately without stale imperative text
  useEffect(() => {
    if (isDragging) return;
    if (pillWrapperRef.current) {
      pillWrapperRef.current.style.top = `${clampedFraction * 100}%`;
    }
    if (percentSpanRef.current) {
      percentSpanRef.current.textContent = `${currentPercent}%`;
    }
  }, [clampedFraction, currentPercent, isDragging, isVisible]);

  // Synchronous native touch capture: attaches window touchmove with { passive: false } IMMEDIATELY inside touchstart
  // This guarantees iOS Safari can NEVER hijack the gesture into native document scrolling.
  // Зависимость isVisible обязательна: при скрытии/появлении пилюли (AnimatePresence) DOM-узел
  // пересоздаётся, и без этого эффекта слушатель touchstart остаётся на отмершем элементе —
  // пилюля становится незахватываемой для тача.
  useEffect(() => {
    if (!isVisible) return;
    const el = pillWrapperRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (dragSessionRef.current) return;

      const touch = e.targetTouches[0] || e.touches[0];
      if (!touch) return;

      if (e.cancelable) {
        e.preventDefault();
      }
      e.stopPropagation();

      document.body.style.userSelect = 'none';

      const trackH = getUsableTrackHeight();
      const currentFrac =
        typeof progressFractionRef.current === 'number' && !isNaN(progressFractionRef.current)
          ? Math.max(0, Math.min(1, progressFractionRef.current))
          : clampedFractionRef.current;

      const onWindowTouchMove = (moveEvent: TouchEvent) => {
        if (!dragSessionRef.current || dragSessionRef.current.type !== 'touch') return;
        let trackedTouch: Touch | null = null;
        for (let i = 0; i < moveEvent.touches.length; i++) {
          if (moveEvent.touches[i].identifier === dragSessionRef.current.id) {
            trackedTouch = moveEvent.touches[i];
            break;
          }
        }
        if (!trackedTouch) return;
        if (moveEvent.cancelable) {
          moveEvent.preventDefault();
        }
        const frac = calculateFracFromDelta(trackedTouch.clientY);
        applyFraction(frac);
      };

      const onWindowTouchEnd = (endEvent: TouchEvent) => {
        if (!dragSessionRef.current || dragSessionRef.current.type !== 'touch') return;
        let touchStillActive = false;
        for (let i = 0; i < endEvent.touches.length; i++) {
          if (endEvent.touches[i].identifier === dragSessionRef.current.id) {
            touchStillActive = true;
            break;
          }
        }
        if (!touchStillActive) {
          finishDrag();
        }
      };

      const cleanupWindowTouchListeners = () => {
        window.removeEventListener('touchmove', onWindowTouchMove, { capture: true } as any);
        window.removeEventListener('touchend', onWindowTouchEnd, { capture: true } as any);
        window.removeEventListener('touchcancel', onWindowTouchEnd, { capture: true } as any);
      };

      dragSessionRef.current = {
        type: 'touch',
        id: touch.identifier,
        startY: touch.clientY,
        startFrac: currentFrac,
        trackHeight: trackH,
        cleanupListeners: cleanupWindowTouchListeners,
      };

      // SYNCHRONOUSLY attach capture listeners to window right now before any touchmove can fire
      window.addEventListener('touchmove', onWindowTouchMove, { passive: false, capture: true });
      window.addEventListener('touchend', onWindowTouchEnd, { capture: true });
      window.addEventListener('touchcancel', onWindowTouchEnd, { capture: true });

      setIsDragging(true);
      vibrate(8);
      onScrubStart();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
    };
    // В deps только стабильные колбэки + факт монтирования пилюли: НЕ clampedFraction,
    // иначе слушатель переаттачится на каждом кадре скролла (churn) и возникает гонка
    // «новый DOM-узел без слушателя».
  }, [isVisible, getUsableTrackHeight, calculateFracFromDelta, applyFraction, finishDrag, onScrubStart]);

  // Velocity-gating (анти-захват флика): во время активного скролла пилюля — декоративная
  // (pointer-events: none через data-grabbable="false"). Становится интерактивной через 380 мс
  // после остановки скролла — как нативный скроллбар iOS. Это устраняет главный источник жалоб
  // на тач-устройствах: пилюля появлялась прямо под пальцем и перехватывала следующий тач,
  // превращая прокрутку документа в скраб с гигантским усилением.
  useEffect(() => {
    const GRAB_DELAY_MS = 380;
    let idleTimer: number | null = null;
    const apply = (grabbable: boolean) => {
      const el = pillWrapperRef.current;
      if (!el) return;
      if (el.dataset.grabbable !== String(grabbable)) {
        el.dataset.grabbable = String(grabbable);
      }
    };
    const handleDocScroll = () => {
      // Во время скраба и сразу после отпускания (остаточный scroll от финального scrollTo)
      // пилюля всегда интерактивна — сами вызываем scrollTo
      if (dragSessionRef.current || performance.now() - lastDragEndTimeRef.current < 180) return;
      apply(false);
      if (idleTimer !== null) clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        idleTimer = null;
        apply(true);
      }, GRAB_DELAY_MS);
    };
    window.addEventListener('scroll', handleDocScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleDocScroll);
      if (idleTimer !== null) clearTimeout(idleTimer);
    };
  }, []);

  // Pointer event capture for desktop mouse, pen, trackpad
  const handlePillPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // If touched on mobile, the native touchstart handler above handles it synchronously
    if (e.pointerType === 'touch') return;
    if (e.button !== 0 || dragSessionRef.current) return;

    e.preventDefault();
    e.stopPropagation();

    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {}

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const trackH = getUsableTrackHeight();
    const currentFrac =
      typeof progressFractionRef.current === 'number' && !isNaN(progressFractionRef.current)
        ? Math.max(0, Math.min(1, progressFractionRef.current))
        : clampedFraction;

    const onWindowPointerMove = (moveEvent: PointerEvent) => {
      if (!dragSessionRef.current || dragSessionRef.current.type !== 'pointer') return;
      if (moveEvent.pointerId !== dragSessionRef.current.id) return;
      if (moveEvent.cancelable) {
        moveEvent.preventDefault();
      }
      const frac = calculateFracFromDelta(moveEvent.clientY);
      applyFraction(frac);
    };

    const onWindowPointerUp = (endEvent: PointerEvent) => {
      if (!dragSessionRef.current || dragSessionRef.current.type !== 'pointer') return;
      if (endEvent.pointerId === dragSessionRef.current.id) {
        try {
          targetEl.releasePointerCapture(endEvent.pointerId);
        } catch {}
        finishDrag();
      }
    };

    const cleanupWindowPointerListeners = () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
    };

    dragSessionRef.current = {
      type: 'pointer',
      id: e.pointerId,
      startY: e.clientY,
      startFrac: currentFrac,
      trackHeight: trackH,
      cleanupListeners: cleanupWindowPointerListeners,
    };

    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);

    setIsDragging(true);
    vibrate(8);
    onScrubStart();
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="mobile-unified-nav"
          initial={{ opacity: 0, x: 48 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 48, transition: { duration: 0.22, ease: 'easeInOut' } }}
          transition={{ type: 'spring', stiffness: 450, damping: 32, mass: 0.8 }}
          className="fixed right-0 z-[85] select-none pointer-events-none w-[92px]
            top-[calc(var(--header-height)+12px)]
            bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom,0px)+14px)]
            md:bottom-[80px]"
        >
          {/* 1. Purely Visual Companion Rail Track (pointer-events-none so it NEVER steals taps from heading Note/Bookmark icons) */}
          <div
            ref={trackRef}
            className={`absolute right-1 top-0 bottom-0 rounded-full transition-all duration-200 pointer-events-none ${
              isDragging
                ? 'w-[5px] bg-[var(--surface-color)] shadow-md border border-[var(--border-color)]'
                : 'w-[3px] bg-[var(--border-color)]/60'
            }`}
          >
            {/* Structural Chapter & Bookmark Markers (Visual indicator only on mobile) */}
            <MarkersLayer
              positions={markerPositions}
              bookmarks={bookmarks}
            />
          </div>

          {/* 2. Usable Track Container (inset by pillHeight at bottom so top: 0%..100% maps 1:1 to full rail height) */}
          <div
            ref={usableTrackRef}
            style={{ top: 0, bottom: `${pillHeight}px` }}
            className="absolute right-[10px] left-0 pointer-events-none"
          >
            <div
              ref={pillWrapperRef}
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              data-minimap-pill="true"
              data-grabbable="true"
              style={{
                top: `${clampedFraction * 100}%`,
                height: `${pillHeight}px`,
              }}
              className="minimap-pill absolute right-0 flex items-center justify-end pointer-events-auto cursor-grab active:cursor-grabbing touch-none select-none before:content-[''] before:absolute before:-inset-y-4 before:-inset-x-4 before:pointer-events-auto"
              onPointerDown={handlePillPointerDown}
            >
              <div
                ref={pillBoxRef}
                className={`relative h-[32px] px-2.5 rounded-full flex items-center gap-1.5 shadow-md transition-[border-color,background-color,box-shadow,transform] duration-150 backdrop-blur-md border touch-none select-none pointer-events-auto ${
                  isDragging
                    ? 'bg-[var(--surface-color)] border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/40 scale-105 shadow-xl'
                    : 'bg-[var(--surface-color)]/95 border-[var(--border-color)] hover:border-[var(--border-hover)]'
                }`}
              >
                {/* Progress Percentage */}
                <span
                  ref={percentSpanRef}
                  className="font-mono text-xs font-bold tabular-nums text-[var(--text-color)] pointer-events-none touch-none select-none"
                >
                  {currentPercent}%
                </span>

                {/* Scrub Icon */}
                <ArrowUpDown
                  className={`w-3.5 h-3.5 transition-colors pointer-events-none touch-none select-none ${
                    isDragging ? 'text-[var(--accent-color)]' : 'text-[var(--text-muted)]'
                  }`}
                />

                {/* Live Section Title Badge during dragging (appears to the left) */}
                {isDragging && activeTitle && (
                  <div
                    className="absolute right-full mr-2.5 top-1/2 -translate-y-1/2 max-w-[min(280px,calc(100vw-130px))] px-3 py-1.5 rounded-xl
                      bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] shadow-2xl text-xs font-semibold
                      text-[var(--text-color)] truncate pointer-events-none whitespace-nowrap animate-in fade-in zoom-in-95 duration-150"
                  >
                    {activeTitle}
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

export const MiniMap = () => {
  const tripCode = useAppStore((s) => s.tripCode);
  const readingFontSize = useAppStore((s) => s.readingFontSize);
  const headers = useUiStore((s) => s.headers);
  const activePanel = useUiStore((s) => s.activePanel);
  const setMinimapRightOffset = useUiStore((s) => s.setMinimapRightOffset);
  const bookmarks = useDataStore((s) => s.bookmarks);
  const minimapMode = useMinimapMode();

  const [geometry, setGeometry] = useState<MinimapGeometry>({
    documentHeight: 0,
    viewportHeight: 0,
    scrollTop: 0,
    markerPositions: [],
  });

  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isScrolledVisible, setIsScrolledVisible] = useState(false);
  const [hoveredHeader, setHoveredHeader] = useState<{ title: string; top: number } | null>(null);
  const [rightOffset, setRightOffset] = useState<number>(24);
  const [progressFraction, setProgressFraction] = useState<number>(0);
  const [activeHeaderTitle, setActiveHeaderTitle] = useState<string | null>(null);

  // Зеркала для скролл-эффекта с deps=[]: слушатели навсегда одни и те же, данные — свежие через ref.
  // Иначе любой recalculateGeometry (RO от ленивых картинок, коллапс тулбара iOS) перезапускал бы
  // эффект скролла: cleanup отменял отложенный scroll-rAF и таймер скрытия — на тач-устройствах
  // пилюля «умирала» до следующего навигационного события (см. Task 30).
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;
  const minimapModeRef = useRef(minimapMode);
  minimapModeRef.current = minimapMode;

  const minimapRef = useRef<HTMLDivElement>(null);
  const viewportIndicatorRef = useRef<HTMLDivElement>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHapticTitleRef = useRef<string | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragCooldownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrubScrollRafRef = useRef<number | null>(null);
  const pendingScrubTargetRef = useRef<number | null>(null);
  // Тач-сессия на десктопной рельсе (планшеты 768–1023px): драг с порогом вместо мгновенного прыжка
  const railTouchSessionRef = useRef<{ startY: number; startScroll: number; trackHeight: number } | null>(null);
  const railTouchDraggingRef = useRef<boolean>(false);

  // Мгновенный сброс индикатора при переключении активного путеводителя
  useEffect(() => {
    setProgressFraction(0);
    setActiveHeaderTitle(null);
    setIsScrolledVisible(false);
    setHoveredHeader(null);
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
    if (scrubScrollRafRef.current !== null) {
      cancelAnimationFrame(scrubScrollRafRef.current);
      scrubScrollRafRef.current = null;
    }
    pendingScrubTargetRef.current = null;
  }, [tripCode]);

  /**
   * Recalculates document dimensions and caches absolute positions of headers.
   * Triggered on resize, content updates, font loads, and scroll unlock - NEVER on every scroll event.
   */
  const recalculateGeometry = useCallback(() => {
    const {
      docHeight,
      viewportHeight: winHeight,
      scrollTop: currentScrollTop,
    } = getEffectiveScrollMetrics();

    if (docHeight <= 0) return;

    const bodyTop = document.body ? document.body.getBoundingClientRect().top : -currentScrollTop;
    const newPositions: MarkerPosition[] = [];
    let fallbackHeaders: HTMLElement[] | null = null;
    headers.forEach((header) => {
      let el = document.getElementById(header.id);
      if (!el) {
        if (!fallbackHeaders) {
          fallbackHeaders = Array.from(
            document.querySelectorAll('.markdown-body h1, .markdown-body h2, .markdown-body h3')
          );
        }
        el = fallbackHeaders.find((h) => h.textContent?.includes(header.title)) ?? null;
      }
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Инвариантное смещение от верха document.body (не зависит от position: fixed или iOS overscroll)
      const offsetTop = Math.max(0, rect.top - bodyTop);
      const percentage = Math.min(100, Math.max(0, (offsetTop / docHeight) * 100));
      newPositions.push({
        ...header,
        offsetTop,
        percentage,
      });
    });

    setGeometry((prev) => {
      // Bail-out: если геометрия фактически не изменилась — не создаём новые массивы и объекты.
      // Каждый setGeometry с новым markerPositions перезапускал бы подписки и ре-рендеры (RO-шторм).
      const same =
        prev.documentHeight === docHeight &&
        prev.viewportHeight === winHeight &&
        prev.scrollTop === currentScrollTop &&
        prev.markerPositions.length === newPositions.length &&
        prev.markerPositions.every((m, i) => {
          const n = newPositions[i];
          return (
            n &&
            m.id === n.id &&
            Math.abs(m.offsetTop - n.offsetTop) < 0.5 &&
            Math.abs(m.percentage - n.percentage) < 0.05
          );
        });
      if (same) return prev;
      return {
        documentHeight: docHeight,
        viewportHeight: winHeight,
        scrollTop: currentScrollTop,
        markerPositions: newPositions,
      };
    });

    // Companion rail offset relative to .markdown-body bounds on wide viewports
    const markdownBody = document.querySelector('.markdown-body');
    if (markdownBody && minimapMode === 'desktop-rail') {
      const readerRect = markdownBody.getBoundingClientRect();
      const spaceToRight = window.innerWidth - readerRect.right;
      const targetOffset = spaceToRight - 28 - 12;
      const computedRight = Math.max(24, Math.round(targetOffset));
      setRightOffset(computedRight);
      const prevOffset = useUiStore.getState().minimapRightOffset;
      if (prevOffset !== computedRight) {
        setMinimapRightOffset(computedRight);
      }
    } else {
      setRightOffset(24);
      const prevDefault = useUiStore.getState().minimapRightOffset;
      if (prevDefault !== 24) {
        setMinimapRightOffset(24);
      }
    }
  }, [headers, setMinimapRightOffset, minimapMode, tripCode, readingFontSize]);

  // Offset recalculation when side panels toggle push layout
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      recalculateGeometry();
    });
    return () => cancelAnimationFrame(rafId);
  }, [activePanel, recalculateGeometry]);

  // Multi-trigger geometry observation (Headers, RAF, ResizeObserver, Fonts, Orientation, Scroll Unlock)
  useLayoutEffect(() => {
    let rafId: number | null = null;

    const scheduleRecalculate = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        recalculateGeometry();
        rafId = null;
      });
    };

    scheduleRecalculate();

    const resizeObserver = new ResizeObserver(() => scheduleRecalculate());
    resizeObserver.observe(document.documentElement);
    if (document.body) resizeObserver.observe(document.body);

    const mainEl = document.querySelector('main');
    if (mainEl) resizeObserver.observe(mainEl);

    const markdownBody = document.querySelector('.markdown-body');
    if (markdownBody) resizeObserver.observe(markdownBody);

    window.addEventListener('resize', scheduleRecalculate);
    window.addEventListener('orientationchange', scheduleRecalculate);
    window.addEventListener('nomadic:scroll-unlocked', scheduleRecalculate);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleRecalculate);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', scheduleRecalculate);
      window.removeEventListener('orientationchange', scheduleRecalculate);
      window.removeEventListener('nomadic:scroll-unlocked', scheduleRecalculate);
    };
  }, [recalculateGeometry]);

  // 120Hz-optimized scroll handler: rAF-throttled, unified scroll metrics with ReadingProgress & useReadingProgress
  // deps=[] — подписка живёт весь жизненный цикл компонента. Все изменяемые данные читаются через
  // geometryRef/minimapModeRef/isDraggingRef: recalculateGeometry и смена режима НЕ должны
  // пересоздавать слушатели. Раньше deps включали geometry.markerPositions (новый массив на каждый
  // пересчёт), и RO-шторм от ленивых изображений/тулбара iOS вызывал цикл cleanup→subscribe прямо
  // во время скролла: cleanup отменял отложенный scroll-rAF и сбрасывал таймер скрытия, из-за чего
  // на тач-устройствах пилюля не появлялась при скролле до следующего навигационного события.
  useEffect(() => {
    let rafId: number | null = null;

    const computeScrollState = (fromUserScroll: boolean) => {
      rafId = null;

      // CRITICAL: Prevent feedback loop while dragging or immediately after release
      if (isDraggingRef.current) return;

      const {
        scrollTop: currentScroll,
        docHeight,
        viewportHeight: winHeight,
        fraction,
        isLocked,
      } = getEffectiveScrollMetrics();

      if (isLocked && fromUserScroll) {
        return;
      }

      if (minimapModeRef.current === 'desktop-rail') {
        if (viewportIndicatorRef.current && docHeight > 0) {
          const hPct = Math.min(100, Math.max(5, (winHeight / docHeight) * 100));
          const tPct = fraction * (100 - hPct);
          viewportIndicatorRef.current.style.transform = `translateY(${tPct}%) scaleY(${hPct / 100})`;
        }
        return;
      }

      setProgressFraction((prev) =>
        !fromUserScroll || Math.abs(prev - fraction) >= 0.0015 ? fraction : prev
      );

      // Filter for major chapters and destinations (level <= 2) so activeHeaderTitle tracks meaningful milestones
      const markerPositions = geometryRef.current.markerPositions;
      const majorMarkers = markerPositions.filter((m) => m.level <= 2);
      const candidates = majorMarkers.length > 0 ? majorMarkers : markerPositions;
      const triggerY = currentScroll + winHeight * 0.3;
      let matchedTitle: string | null = null;
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (candidates[i].offsetTop <= triggerY) {
          matchedTitle = candidates[i].title;
          break;
        }
      }
      if (!matchedTitle && candidates.length > 0) {
        matchedTitle = candidates[0].title;
      }
      if (matchedTitle) {
        setActiveHeaderTitle((prev) => (prev === matchedTitle ? prev : matchedTitle));
      }

      if (fromUserScroll) {
        setIsScrolledVisible((prev) => (prev ? prev : true));
        if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
        hideTimeoutRef.current = setTimeout(() => {
          if (!isDraggingRef.current) {
            setIsScrolledVisible(false);
          }
        }, 2800);
      }
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(() => computeScrollState(true));
      }
    };

    const handleScrollUnlocked = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      rafId = requestAnimationFrame(() => computeScrollState(false));
    };

    const handleNavigatedToSection = (e: Event) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      const detail = (e as CustomEvent<{ targetY?: number }>).detail;
      const { maxScroll, docHeight, viewportHeight: winHeight } = getEffectiveScrollMetrics();
      const currentScroll = typeof detail?.targetY === 'number' ? detail.targetY : window.scrollY;
      const fraction = maxScroll > 0 ? Math.min(1, Math.max(0, currentScroll / maxScroll)) : 0;

      if (minimapModeRef.current === 'desktop-rail' && viewportIndicatorRef.current && docHeight > 0) {
        const hPct = Math.min(100, Math.max(5, (winHeight / docHeight) * 100));
        const tPct = fraction * (100 - hPct);
        viewportIndicatorRef.current.style.transform = `translateY(${tPct}%) scaleY(${hPct / 100})`;
      }

      setProgressFraction(fraction);

      // Locate major landmark/chapter title for the navigated section
      const markerPositions = geometryRef.current.markerPositions;
      const majorMarkers = markerPositions.filter((m) => m.level <= 2);
      const candidates = majorMarkers.length > 0 ? majorMarkers : markerPositions;
      const triggerY = currentScroll + winHeight * 0.3;
      let matchedTitle: string | null = null;
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (candidates[i].offsetTop <= triggerY) {
          matchedTitle = candidates[i].title;
          break;
        }
      }
      if (!matchedTitle && candidates.length > 0) {
        matchedTitle = candidates[0].title;
      }
      if (matchedTitle) {
        setActiveHeaderTitle(matchedTitle);
      }

      setIsScrolledVisible(true);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = setTimeout(() => {
        if (!isDraggingRef.current) {
          setIsScrolledVisible(false);
        }
      }, 2800);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('scrollend', handleScroll, { passive: true });
    window.addEventListener('nomadic:scroll-unlocked', handleScrollUnlocked);
    window.addEventListener('nomadic:navigated-to-section', handleNavigatedToSection);
    computeScrollState(false); // Initial computation without showing pill

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('scrollend', handleScroll);
      window.removeEventListener('nomadic:scroll-unlocked', handleScrollUnlocked);
      window.removeEventListener('nomadic:navigated-to-section', handleNavigatedToSection);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    };
  }, []);

  // Mobile Scrubber callbacks
  const handleMobileScrubStart = useCallback(() => {
    if (dragCooldownTimeoutRef.current) clearTimeout(dragCooldownTimeoutRef.current);
    isDraggingRef.current = true;
    setIsDragging(true);
    useUiStore.getState().setIsMobileScrubbing(true);
    if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
  }, []);

  const handleMobileScrubMove = useCallback(
    (fraction: number) => {
      setProgressFraction(fraction);

      const { maxScroll: scrollableDist, viewportHeight: winHeight } = getEffectiveScrollMetrics();
      const targetScroll = fraction * scrollableDist;
      pendingScrubTargetRef.current = targetScroll;

      // Coalesce window.scrollTo into requestAnimationFrame so multiple touch samples per frame
      // never mutate scroll position mid-event-dispatch on iOS Safari
      if (scrubScrollRafRef.current === null) {
        scrubScrollRafRef.current = requestAnimationFrame(() => {
          scrubScrollRafRef.current = null;
          if (pendingScrubTargetRef.current !== null) {
            const top = pendingScrubTargetRef.current;
            pendingScrubTargetRef.current = null;
            window.scrollTo({
              top,
              behavior: 'auto',
            });
          }
        });
      }

      // Filter for major chapters and destinations (level <= 2) so haptics and badge track key milestones
      const majorMarkers = geometry.markerPositions.filter((m) => m.level <= 2);
      const candidates = majorMarkers.length > 0 ? majorMarkers : geometry.markerPositions;
      const triggerY = targetScroll + winHeight * 0.3;
      let nearestMarker: MarkerPosition | undefined;
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (candidates[i].offsetTop <= triggerY) {
          nearestMarker = candidates[i];
          break;
        }
      }
      if (!nearestMarker && candidates.length > 0) {
        nearestMarker = candidates[0];
      }

      if (nearestMarker && nearestMarker.title !== lastHapticTitleRef.current) {
        lastHapticTitleRef.current = nearestMarker.title;
        setActiveHeaderTitle(nearestMarker.title);
        vibrate(8);
      }
    },
    [geometry.markerPositions]
  );

  const handleMobileScrubEnd = useCallback(() => {
    if (scrubScrollRafRef.current !== null) {
      cancelAnimationFrame(scrubScrollRafRef.current);
      scrubScrollRafRef.current = null;
    }
    if (pendingScrubTargetRef.current !== null) {
      const top = pendingScrubTargetRef.current;
      pendingScrubTargetRef.current = null;
      window.scrollTo({
        top,
        behavior: 'auto',
      });
    }

    setIsDragging(false);
    useUiStore.getState().setIsMobileScrubbing(false);
    lastHapticTitleRef.current = null;

    // Retain isDraggingRef = true for 160ms so residual asynchronous scroll events do not cause a jump
    if (dragCooldownTimeoutRef.current) clearTimeout(dragCooldownTimeoutRef.current);
    dragCooldownTimeoutRef.current = setTimeout(() => {
      isDraggingRef.current = false;
    }, 160);

    if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    hideTimeoutRef.current = setTimeout(() => {
      setIsScrolledVisible(false);
    }, 2800);
  }, []);

  // Desktop Rail Pointer Event
  const handleDesktopPointerEvent = useCallback(
    (clientY: number, dragging: boolean) => {
      if (!minimapRef.current || geometry.documentHeight <= 0) return;
      const rect = minimapRef.current.getBoundingClientRect();
      let y = clientY - rect.top;
      y = Math.max(0, Math.min(y, rect.height));
      const percentage = y / rect.height;
      const targetScroll = percentage * geometry.documentHeight;

      window.scrollTo({
        top: targetScroll - window.innerHeight / 2,
        behavior: dragging ? 'auto' : 'smooth',
      });

      // Locate closest marker for tooltip display
      let closestMarker: MarkerPosition | null = null;
      let minDistance = Infinity;

      geometry.markerPositions.forEach((marker) => {
        const markerY = rect.top + rect.height * (marker.percentage / 100);
        const distance = Math.abs(clientY - markerY);
        if (distance < minDistance) {
          minDistance = distance;
          closestMarker = marker;
        }
      });

      if (closestMarker) {
        const markerY = rect.top + rect.height * ((closestMarker as MarkerPosition).percentage / 100);
        setHoveredHeader({
          title: (closestMarker as MarkerPosition).title,
          top: markerY,
        });
      }
    },
    [geometry.documentHeight, geometry.markerPositions]
  );

  const handleBookmarkClick = useCallback((sectionId: string) => {
    vibrate(8);
    scrollToAndHighlight(sectionId, 100);
  }, []);

  const handleMarkerSelect = useCallback((id: string) => {
    vibrate(8);
    scrollToAndHighlight(id, 120);
  }, []);

  const applyRailTouchScrub = useCallback((top: number, rect: DOMRect) => {
    const { maxScroll, docHeight, viewportHeight: winHeight } = getEffectiveScrollMetrics();
    const clampedTop = Math.max(0, Math.min(top, Math.max(0, maxScroll)));

    if (viewportIndicatorRef.current && docHeight > 0) {
      const hPct = Math.min(100, Math.max(5, (winHeight / docHeight) * 100));
      const fraction = maxScroll > 0 ? Math.min(1, Math.max(0, clampedTop / maxScroll)) : 0;
      const tPct = fraction * (100 - hPct);
      viewportIndicatorRef.current.style.transform = `translateY(${tPct}%) scaleY(${hPct / 100})`;
    }

    pendingScrubTargetRef.current = clampedTop;
    if (scrubScrollRafRef.current === null) {
      scrubScrollRafRef.current = requestAnimationFrame(() => {
        scrubScrollRafRef.current = null;
        if (pendingScrubTargetRef.current !== null) {
          const targetY = pendingScrubTargetRef.current;
          pendingScrubTargetRef.current = null;
          window.scrollTo({ top: targetY, behavior: 'auto' });
        }
      });
    }

    const markerPositions = geometryRef.current.markerPositions;
    const majorMarkers = markerPositions.filter((m) => m.level <= 2);
    const candidates = majorMarkers.length > 0 ? majorMarkers : markerPositions;
    const triggerY = clampedTop + winHeight * 0.3;
    let nearestMarker: MarkerPosition | undefined;
    for (let i = candidates.length - 1; i >= 0; i--) {
      if (candidates[i].offsetTop <= triggerY) {
        nearestMarker = candidates[i];
        break;
      }
    }
    if (!nearestMarker && candidates.length > 0) {
      nearestMarker = candidates[0];
    }

    if (nearestMarker) {
      const markerY = rect.top + rect.height * (nearestMarker.percentage / 100);
      setHoveredHeader((prev) =>
        prev && prev.title === nearestMarker!.title && Math.abs(prev.top - markerY) < 1
          ? prev
          : { title: nearestMarker!.title, top: markerY }
      );
      if (nearestMarker.title !== lastHapticTitleRef.current) {
        lastHapticTitleRef.current = nearestMarker.title;
        vibrate(8);
      }
    }
  }, []);

  const finishRailTouchSession = useCallback(
    (clientY?: number) => {
      const session = railTouchSessionRef.current;
      if (!session) return;
      const wasDragging = railTouchDraggingRef.current;
      railTouchSessionRef.current = null;
      railTouchDraggingRef.current = false;

      if (scrubScrollRafRef.current !== null) {
        cancelAnimationFrame(scrubScrollRafRef.current);
        scrubScrollRafRef.current = null;
      }
      if (pendingScrubTargetRef.current !== null) {
        const targetY = pendingScrubTargetRef.current;
        pendingScrubTargetRef.current = null;
        window.scrollTo({ top: targetY, behavior: 'auto' });
      }

      setIsDragging(false);
      setHoveredHeader(null);
      lastHapticTitleRef.current = null;

      if (wasDragging) {
        if (dragCooldownTimeoutRef.current) clearTimeout(dragCooldownTimeoutRef.current);
        dragCooldownTimeoutRef.current = setTimeout(() => {
          isDraggingRef.current = false;
        }, 160);
      } else {
        isDraggingRef.current = false;
        if (typeof clientY === 'number') {
          handleDesktopPointerEvent(clientY, false);
        }
      }
    },
    [handleDesktopPointerEvent]
  );

  // Нативный touch-движок для десктопной рельсы (планшеты >= 768px):
  // синхронный захват window touchmove с { passive: false, capture: true } исключает
  // потерю жеста при выходе пальца за узкую полосу рельсы и блокирует нативный скролл страницы
  useEffect(() => {
    if (minimapMode !== 'desktop-rail') return;
    const railEl = minimapRef.current;
    if (!railEl) return;

    let activeTouchId: number | null = null;

    const onWindowTouchMove = (e: TouchEvent) => {
      const session = railTouchSessionRef.current;
      if (!session) return;
      let touch: Touch | undefined;
      if (activeTouchId !== null) {
        for (let i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === activeTouchId) {
            touch = e.touches[i];
            break;
          }
        }
      }
      if (!touch && e.touches.length > 0) {
        touch = e.touches[0];
      }
      if (!touch) return;

      if (e.cancelable) e.preventDefault();

      const dy = touch.clientY - session.startY;
      if (!railTouchDraggingRef.current) {
        if (Math.abs(dy) < 8) return;
        railTouchDraggingRef.current = true;
        if (dragCooldownTimeoutRef.current) clearTimeout(dragCooldownTimeoutRef.current);
        isDraggingRef.current = true;
        setIsDragging(true);
        vibrate(8);
      }

      const rect = railEl.getBoundingClientRect();
      const { maxScroll } = getEffectiveScrollMetrics();
      const delta = (dy / session.trackHeight) * Math.max(0, maxScroll);
      applyRailTouchScrub(session.startScroll + delta, rect);
    };

    const detachWindowTouch = () => {
      window.removeEventListener('touchmove', onWindowTouchMove, true);
      window.removeEventListener('touchend', onWindowTouchEnd, true);
      window.removeEventListener('touchcancel', onWindowTouchCancel, true);
    };

    const onWindowTouchEnd = (e: TouchEvent) => {
      let endY: number | undefined;
      if (e.changedTouches && e.changedTouches.length > 0) {
        endY = e.changedTouches[0].clientY;
      }
      activeTouchId = null;
      detachWindowTouch();
      finishRailTouchSession(endY);
    };

    const onWindowTouchCancel = () => {
      activeTouchId = null;
      detachWindowTouch();
      finishRailTouchSession(undefined);
    };

    const onRailTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const rect = railEl.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;

      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      activeTouchId = touch.identifier;
      const { scrollTop: currentScrollTop } = getEffectiveScrollMetrics();
      railTouchSessionRef.current = {
        startY: touch.clientY,
        startScroll: currentScrollTop,
        trackHeight: Math.max(120, rect.height),
      };
      railTouchDraggingRef.current = false;

      detachWindowTouch();
      window.addEventListener('touchmove', onWindowTouchMove, { passive: false, capture: true });
      window.addEventListener('touchend', onWindowTouchEnd, { passive: true, capture: true });
      window.addEventListener('touchcancel', onWindowTouchCancel, { passive: true, capture: true });
    };

    railEl.addEventListener('touchstart', onRailTouchStart, { passive: false });
    return () => {
      railEl.removeEventListener('touchstart', onRailTouchStart);
      detachWindowTouch();
    };
  }, [minimapMode, applyRailTouchScrub, finishRailTouchSession]);

  // Mode 1: Mobile Unified Navigator (< 768px)
  if (minimapMode === 'mobile-pill') {
    return (
      <MobileUnifiedNavigator
        progressFraction={progressFraction}
        isScrolledVisible={isScrolledVisible}
        activeTitle={activeHeaderTitle}
        markerPositions={geometry.markerPositions}
        bookmarks={bookmarks}
        onScrubStart={handleMobileScrubStart}
        onScrubMove={handleMobileScrubMove}
        onScrubEnd={handleMobileScrubEnd}
      />
    );
  }

  // Mode 2: Desktop Companion Rail (≥ 768px)
  const { documentHeight, viewportHeight, markerPositions } = geometry;
  const liveMetrics = getEffectiveScrollMetrics();
  const effectiveDocHeight = documentHeight > 0 ? documentHeight : liveMetrics.docHeight;
  const effectiveWinHeight = viewportHeight > 0 ? viewportHeight : liveMetrics.viewportHeight;
  const heightPercent =
    effectiveDocHeight > 0 ? Math.min(100, Math.max(5, (effectiveWinHeight / effectiveDocHeight) * 100)) : 0;
  const topPercent =
    effectiveDocHeight > 0
      ? Math.min(100 - heightPercent, Math.max(0, liveMetrics.fraction * (100 - heightPercent)))
      : 0;

  const isActive = isDragging || isHovered;
  const isVisible = true; // Always visible in desktop rail mode

  return (
    <>
      <div
        ref={minimapRef}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        className={`minimap ${isVisible ? 'visible' : ''} ${isActive ? 'active' : ''}`}
        style={{ right: `${rightOffset}px` }}
        onPointerDown={(e) => {
          if (e.pointerType === 'touch') {
            // Обрабатывается синхронным нативным touchstart-движком выше;
            // дублирующий фоллбэк на случай синтетических pointer-событий без Touch API
            if (railTouchSessionRef.current) return;
            const rect = minimapRef.current?.getBoundingClientRect();
            if (!rect) return;
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
            const { scrollTop: currentScrollTop } = getEffectiveScrollMetrics();
            railTouchSessionRef.current = {
              startY: e.clientY,
              startScroll: currentScrollTop,
              trackHeight: Math.max(120, rect.height),
            };
            railTouchDraggingRef.current = false;
            return;
          }
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          setIsDragging(true);
          handleDesktopPointerEvent(e.clientY, true);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch') {
            const session = railTouchSessionRef.current;
            if (!session) return;
            const dy = e.clientY - session.startY;
            if (!railTouchDraggingRef.current) {
              if (Math.abs(dy) < 8) return;
              railTouchDraggingRef.current = true;
              if (dragCooldownTimeoutRef.current) clearTimeout(dragCooldownTimeoutRef.current);
              isDraggingRef.current = true;
              setIsDragging(true);
              vibrate(8);
            }
            const rect = minimapRef.current?.getBoundingClientRect();
            if (!rect) return;
            const { maxScroll } = getEffectiveScrollMetrics();
            const delta = (dy / session.trackHeight) * Math.max(0, maxScroll);
            applyRailTouchScrub(session.startScroll + delta, rect);
            return;
          }
          if (isDragging) {
            if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
              setIsDragging(false);
              if (!isHovered) setHoveredHeader(null);
              return;
            }
            handleDesktopPointerEvent(e.clientY, true);
          } else if (isHovered) {
            if (!minimapRef.current) return;
            const rect = minimapRef.current.getBoundingClientRect();
            let closestMarker: MarkerPosition | null = null;
            let minDistance = Infinity;

            geometry.markerPositions.forEach((marker) => {
              const markerY = rect.top + rect.height * (marker.percentage / 100);
              const distance = Math.abs(e.clientY - markerY);
              if (distance < minDistance) {
                minDistance = distance;
                closestMarker = marker;
              }
            });

            if (closestMarker) {
              const markerY = rect.top + rect.height * ((closestMarker as MarkerPosition).percentage / 100);
              setHoveredHeader({
                title: (closestMarker as MarkerPosition).title,
                top: markerY,
              });
            }
          }
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch') {
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {}
            finishRailTouchSession(e.clientY);
            return;
          }
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
          setIsDragging(false);
          if (!isHovered) setHoveredHeader(null);
        }}
        onPointerCancel={(e) => {
          if (e.pointerType === 'touch') {
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {}
            finishRailTouchSession(undefined);
            return;
          }
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
          setIsDragging(false);
          if (!isHovered) setHoveredHeader(null);
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => {
          setIsHovered(false);
          if (!isDragging) setHoveredHeader(null);
        }}
      >
        <div className="minimap-track">
          <div
            ref={viewportIndicatorRef}
            className="minimap-viewport"
            style={{
              height: '100%',
              transformOrigin: 'top',
              transform: `translateY(${topPercent}%) scaleY(${heightPercent / 100})`,
            }}
          />

          <MarkersLayer
            positions={markerPositions}
            bookmarks={bookmarks}
            onBookmarkClick={handleBookmarkClick}
            onMarkerSelect={handleMarkerSelect}
          />
        </div>
      </div>

      {/* Tooltip for desktop rail */}
      {hoveredHeader && (isHovered || isDragging) && (() => {
        const boundedTop = Math.max(30, Math.min(window.innerHeight - 30, hoveredHeader.top));
        const renderToRight = rightOffset > 180;

        const tooltipPositionStyle = renderToRight
          ? {
              top: `${boundedTop}px`,
              left: `${window.innerWidth - rightOffset + 16}px`,
              right: 'auto',
              maxWidth: '260px',
            }
          : {
              top: `${boundedTop}px`,
              right: `${rightOffset + 20}px`,
              maxWidth: `${Math.max(120, Math.min(250, window.innerWidth - rightOffset - 36))}px`,
            };

        return (
          <div className="minimap-tooltip show" style={tooltipPositionStyle}>
            {hoveredHeader.title}
          </div>
        );
      })()}
    </>
  );
};

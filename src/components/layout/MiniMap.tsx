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
              e.stopPropagation();
              onMarkerSelect(marker.id);
            } : undefined}
            onClick={onBookmarkClick && isBookmarked ? (e) => {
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

  const isPointerDownRef = useRef(false);
  const isMouseDragRef = useRef(false);
  const activeTouchIdRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const startFracRef = useRef<number>(0);
  const trackHeightRef = useRef<number>(1);
  const startClientYRef = useRef<number>(0);
  const pillHeight = 32;

  const clampedFraction = Math.max(0, Math.min(1, progressFraction));
  const currentPercent = Math.min(100, Math.max(0, Math.round(clampedFraction * 100)));

  const progressFractionRef = useRef<number>(clampedFraction);
  if (!isDragging) {
    progressFractionRef.current = clampedFraction;
  }

  const onScrubMoveRef = useRef(onScrubMove);
  onScrubMoveRef.current = onScrubMove;
  const onScrubEndRef = useRef(onScrubEnd);
  onScrubEndRef.current = onScrubEnd;

  const applyFraction = useCallback((frac: number) => {
    progressFractionRef.current = frac;
    // Instant 1:1 DOM updates for pill position, percentage text, and top reading progress bar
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
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    isMouseDragRef.current = false;
    activeTouchIdRef.current = null;
    activePointerIdRef.current = null;
    setIsDragging(false);
    onScrubEndRef.current();
  }, []);

  // Window-level touch & mouse tracking using viewport clientY delta from initial grab:
  // completely immune to iOS Safari WebKit screenY bugs and continuous across gestures
  useEffect(() => {
    if (!isDragging) return;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';

    const handleWindowTouchMove = (e: TouchEvent) => {
      if (!isPointerDownRef.current || activeTouchIdRef.current === null) return;
      let trackedTouch: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === activeTouchIdRef.current) {
          trackedTouch = e.touches[i];
          break;
        }
      }
      if (!trackedTouch) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      const deltaY = trackedTouch.clientY - startClientYRef.current;
      const frac = Math.max(
        0,
        Math.min(1, startFracRef.current + deltaY / trackHeightRef.current)
      );
      applyFraction(frac);
    };

    const handleWindowTouchEnd = (e: TouchEvent) => {
      if (activeTouchIdRef.current === null) return;
      let ended = true;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === activeTouchIdRef.current) {
          ended = false;
          break;
        }
      }
      if (ended) {
        finishDrag();
      }
    };

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (!isPointerDownRef.current || !isMouseDragRef.current) return;
      if ((e.buttons & 1) === 0) {
        finishDrag();
        return;
      }
      e.preventDefault();
      const deltaY = e.clientY - startClientYRef.current;
      const frac = Math.max(
        0,
        Math.min(1, startFracRef.current + deltaY / trackHeightRef.current)
      );
      applyFraction(frac);
    };

    const handleWindowMouseUp = () => {
      if (isMouseDragRef.current) {
        finishDrag();
      }
    };

    window.addEventListener('touchmove', handleWindowTouchMove, { passive: false });
    window.addEventListener('touchend', handleWindowTouchEnd);
    window.addEventListener('touchcancel', handleWindowTouchEnd);
    window.addEventListener('mousemove', handleWindowMouseMove, { passive: false });
    window.addEventListener('mouseup', handleWindowMouseUp);
    window.addEventListener('blur', finishDrag);

    return () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('touchmove', handleWindowTouchMove);
      window.removeEventListener('touchend', handleWindowTouchEnd);
      window.removeEventListener('touchcancel', handleWindowTouchEnd);
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
      window.removeEventListener('blur', finishDrag);
    };
  }, [isDragging, applyFraction, finishDrag]);

  // Direct element-level touch listener with { passive: false } to immediately stop native page panning
  useEffect(() => {
    const el = pillWrapperRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      const touch = e.changedTouches[0] || e.touches[0];
      if (!touch || !usableTrackRef.current) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      e.stopPropagation();

      const usableRect = usableTrackRef.current.getBoundingClientRect();
      const usableH = Math.max(1, usableRect.height);
      trackHeightRef.current = usableH;
      startFracRef.current = progressFractionRef.current;
      startClientYRef.current = touch.clientY;
      activeTouchIdRef.current = touch.identifier;
      activePointerIdRef.current = null;
      isMouseDragRef.current = false;
      isPointerDownRef.current = true;

      setIsDragging(true);
      vibrate(8);
      onScrubStart();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
    };
  }, [onScrubStart]);

  const handlePillPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return; // Handled by native touchstart with non-passive cancelation
    if (e.button !== 0 || isPointerDownRef.current || !usableTrackRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const usableRect = usableTrackRef.current.getBoundingClientRect();
    const usableH = Math.max(1, usableRect.height);
    trackHeightRef.current = usableH;
    startFracRef.current = progressFractionRef.current;
    startClientYRef.current = e.clientY;
    activePointerIdRef.current = e.pointerId;
    activeTouchIdRef.current = null;
    isMouseDragRef.current = true;
    isPointerDownRef.current = true;

    setIsDragging(true);
    vibrate(8);
    onScrubStart();
  };

  const handlePillPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current || !isMouseDragRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    e.preventDefault();
    const deltaY = e.clientY - startClientYRef.current;
    const frac = Math.max(
      0,
      Math.min(1, startFracRef.current + deltaY / trackHeightRef.current)
    );
    applyFraction(frac);
  };

  const handlePillPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && e.pointerId === activePointerIdRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      finishDrag();
    }
  };

  const isVisible = isScrolledVisible || isDragging;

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
              style={{
                top: `${clampedFraction * 100}%`,
                height: `${pillHeight}px`,
              }}
              className="absolute right-0 flex items-center justify-end pointer-events-auto cursor-grab active:cursor-grabbing touch-none select-none before:content-[''] before:absolute before:-inset-y-3 before:-inset-x-3"
              onPointerDown={handlePillPointerDown}
              onPointerMove={handlePillPointerMove}
              onPointerUp={handlePillPointerUp}
              onPointerCancel={handlePillPointerUp}
            >
              <div
                ref={pillBoxRef}
                className={`relative h-[32px] px-2.5 rounded-full flex items-center gap-1.5 shadow-md transition-[border-color,background-color,box-shadow,transform] duration-150 backdrop-blur-md border ${
                  isDragging
                    ? 'bg-[var(--surface-color)] border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/40 scale-105 shadow-xl'
                    : 'bg-[var(--surface-color)]/95 border-[var(--border-color)] hover:border-[var(--border-hover)]'
                }`}
              >
                {/* Progress Percentage */}
                <span
                  ref={percentSpanRef}
                  className="font-mono text-xs font-bold tabular-nums text-[var(--text-color)] pointer-events-none"
                >
                  {currentPercent}%
                </span>

                {/* Scrub Icon */}
                <ArrowUpDown
                  className={`w-3.5 h-3.5 transition-colors pointer-events-none ${
                    isDragging ? 'text-[var(--accent-color)]' : 'text-[var(--text-muted)]'
                  }`}
                />

                {/* Live Section Title Badge during dragging (appears to the left) */}
                {isDragging && activeTitle && (
                  <div
                    className="absolute right-full mr-2.5 top-1/2 -translate-y-1/2 max-w-[210px] px-3 py-1.5 rounded-xl
                      bg-[var(--surface-color)] border border-[var(--border-color)] shadow-xl text-xs font-semibold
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

  const minimapRef = useRef<HTMLDivElement>(null);
  const viewportIndicatorRef = useRef<HTMLDivElement>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHapticTitleRef = useRef<string | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragCooldownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrubScrollRafRef = useRef<number | null>(null);
  const pendingScrubTargetRef = useRef<number | null>(null);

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

    setGeometry({
      documentHeight: docHeight,
      viewportHeight: winHeight,
      scrollTop: currentScrollTop,
      markerPositions: newPositions,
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

      if (minimapMode === 'desktop-rail') {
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

      // Binary/reverse scan from cached markerPositions (with fallback to first marker at top of guide)
      const markers = geometry.markerPositions;
      const triggerY = currentScroll + winHeight * 0.3;
      let matchedTitle: string | null = null;
      for (let i = markers.length - 1; i >= 0; i--) {
        if (markers[i].offsetTop <= triggerY) {
          matchedTitle = markers[i].title;
          break;
        }
      }
      if (!matchedTitle && markers.length > 0) {
        matchedTitle = markers[0].title;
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
        }, 1800);
      }
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(() => computeScrollState(true));
      }
    };

    const handleScrollUnlocked = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => computeScrollState(false));
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('nomadic:scroll-unlocked', handleScrollUnlocked);
    computeScrollState(false); // Initial computation without showing pill

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('nomadic:scroll-unlocked', handleScrollUnlocked);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    };
  }, [geometry.documentHeight, geometry.viewportHeight, geometry.markerPositions, minimapMode, tripCode]);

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

      // Find nearest header and provide tactile ratchet feedback when crossing chapters
      const markers = geometry.markerPositions;
      const triggerY = targetScroll + winHeight * 0.3;
      let nearestMarker: MarkerPosition | undefined;
      for (let i = markers.length - 1; i >= 0; i--) {
        if (markers[i].offsetTop <= triggerY) {
          nearestMarker = markers[i];
          break;
        }
      }
      if (!nearestMarker && markers.length > 0) {
        nearestMarker = markers[0];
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
    }, 1800);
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

  // Mode 1: Mobile Unified Navigator (< 768px or tablet in portrait)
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

  // Mode 2: Desktop Companion Rail (≥ 1024px or tablet in landscape)
  const { documentHeight, viewportHeight, scrollTop, markerPositions } = geometry;
  const heightPercent =
    documentHeight > 0 ? Math.min(100, Math.max(5, (viewportHeight / documentHeight) * 100)) : 0;
  const topPercent =
    documentHeight > 0 ? Math.min(100 - heightPercent, Math.max(0, (scrollTop / documentHeight) * 100)) : 0;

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
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
          setIsDragging(true);
          handleDesktopPointerEvent(e.clientY, true);
        }}
        onPointerMove={(e) => {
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
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {}
          setIsDragging(false);
          if (!isHovered) setHoveredHeader(null);
        }}
        onPointerCancel={(e) => {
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

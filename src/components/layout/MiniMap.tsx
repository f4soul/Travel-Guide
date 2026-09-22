import { useEffect, useLayoutEffect, useState, useRef, useCallback, memo, useMemo } from 'react';
import { useUiStore, HeaderItem } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';

export interface MarkerPosition extends HeaderItem {
  percentage: number;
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
}

const MarkersLayer = memo(function MarkersLayer({ positions, bookmarks }: MarkersLayerProps) {
  // Рельса: только H1–H2 (каркас) + все закладнутые секции любого уровня.
  // Полный набор маркеров (включая H4) делает рельсу нечитаемой сплошной полосой.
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
            className={`minimap-marker ${levelClass} ${bookmarkedClass}`}
            style={{ top: `${marker.percentage}%` }}
          />
        );
      })}
    </div>
  );
});

export const MiniMap = () => {
  const headers = useUiStore((s) => s.headers);
  const activePanel = useUiStore((s) => s.activePanel);
  const setMinimapRightOffset = useUiStore((s) => s.setMinimapRightOffset);
  const bookmarks = useDataStore((s) => s.bookmarks);
  const isDesktop = useIsDesktop();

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

  const minimapRef = useRef<HTMLDivElement>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * UNIT-LEVEL EVENT FLOW 1: Geometry Recalculation
   * Calculates document scroll dimensions and maps each header ID from Zustand store
   * to its exact vertical percentage position on the document page.
   * Also computes the desktop right-alignment offset relative to .markdown-body bounds.
   */
  const recalculateGeometry = useCallback(() => {
    const docHeight = document.documentElement.scrollHeight;
    const winHeight = window.innerHeight;
    const currentScrollTop = window.scrollY;

    if (docHeight <= 0) return;

    const newPositions: MarkerPosition[] = [];
    headers.forEach((header) => {
      let el = document.getElementById(header.id);
      if (!el) {
        const allHeaders = Array.from(document.querySelectorAll('.markdown-body h1, .markdown-body h2, .markdown-body h3'));
        el = allHeaders.find(h => (h as HTMLElement).innerText?.includes(header.title) || h.textContent?.includes(header.title)) as HTMLElement | null;
      }
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const offsetTop = rect.top + currentScrollTop;
      const percentage = Math.min(100, Math.max(0, (offsetTop / docHeight) * 100));
      newPositions.push({
        ...header,
        percentage,
      });
    });

    setGeometry({
      documentHeight: docHeight,
      viewportHeight: winHeight,
      scrollTop: currentScrollTop,
      markerPositions: newPositions,
    });

    // Option A: Companion rail adjacent to content on wide screens
    const markdownBody = document.querySelector('.markdown-body');
    if (markdownBody && isDesktop) {
      const readerRect = markdownBody.getBoundingClientRect();
      const spaceToRight = window.innerWidth - readerRect.right;
      // Position minimap track 28px to the right of content
      const targetOffset = spaceToRight - 28 - 12;
      // Dock at min 24px from window right edge if space is constrained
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
  }, [headers, setMinimapRightOffset, isDesktop]);

  // Push-layout (lg:pl-[460px] на <main>) сдвигает статью при открытии/закрытии панели,
  // но ширина .markdown-body при этом не меняется (max-width: 720) — ResizeObserver
  // молчит. Пересчитываем оффсет синхронно после коммита DOM, до отрисовки кадра.
  useLayoutEffect(() => {
    recalculateGeometry();
  }, [activePanel, recalculateGeometry]);

  // Multi-trigger geometry observation (Headers, RAF, ResizeObserver, Fonts, Orientation)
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

    // Push-сдвиг панели меняет padding-left у <main>, а не размер .markdown-body.
    const mainEl = document.querySelector('main');
    if (mainEl) resizeObserver.observe(mainEl);

    const markdownBody = document.querySelector('.markdown-body');
    if (markdownBody) resizeObserver.observe(markdownBody);

    window.addEventListener('resize', scheduleRecalculate);
    window.addEventListener('orientationchange', scheduleRecalculate);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleRecalculate);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', scheduleRecalculate);
      window.removeEventListener('orientationchange', scheduleRecalculate);
    };
  }, [recalculateGeometry]);

  // Handle mobile scroll visibility (auto-hide after 1500ms of inactivity)
  useEffect(() => {
    const handleScroll = () => {
      // Do not update or flash minimap when mobile modal is locking body scroll
      if (typeof document !== 'undefined' && document.body.classList.contains('mobile-modal-open')) {
        return;
      }

      setGeometry((prev) => ({ ...prev, scrollTop: window.scrollY }));
      setIsScrolledVisible(true);

      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = setTimeout(() => {
        setIsScrolledVisible(false);
      }, 1500);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
    };
  }, []);

  /**
   * UNIT-LEVEL EVENT FLOW 2: Pointer Drag and Tooltip Tracking
   * Converts clientY cursor coordinate into proportional document scroll Y and
   * finds the nearest header marker to display its section title tooltip.
   */
  const handlePointerEvent = useCallback(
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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    handlePointerEvent(e.clientY, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      handlePointerEvent(e.clientY, true);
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
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release capture errors
      }
      setIsDragging(false);
      if (!isHovered) {
        setHoveredHeader(null);
      }
    }
  };

  const { documentHeight, viewportHeight, scrollTop, markerPositions } = geometry;
  const heightPercent =
    documentHeight > 0 ? Math.min(100, Math.max(5, (viewportHeight / documentHeight) * 100)) : 0;
  const topPercent =
    documentHeight > 0 ? Math.min(100 - heightPercent, Math.max(0, (scrollTop / documentHeight) * 100)) : 0;

  const isActive = isDragging || isHovered;
  const isVisible = isDesktop || isScrolledVisible || isActive;

  return (
    <>
      <div
        ref={minimapRef}
        className={`minimap ${isVisible ? 'visible' : ''} ${isActive ? 'active' : ''}`}
        style={isDesktop ? { right: `${rightOffset}px` } : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => {
          setIsHovered(false);
          if (!isDragging) setHoveredHeader(null);
        }}
      >
        <div className="minimap-track">
          <div className="minimap-viewport" style={{ height: '100%', transformOrigin: 'top', transform: `translateY(${topPercent}%) scaleY(${heightPercent / 100})` }} />

          <MarkersLayer positions={markerPositions} bookmarks={bookmarks} />
        </div>
      </div>

      {/* Tooltip */}
      {hoveredHeader && (isHovered || isDragging) && (() => {
        const boundedTop = typeof window !== 'undefined' 
          ? Math.max(30, Math.min(window.innerHeight - 30, hoveredHeader.top)) 
          : hoveredHeader.top;

        // If on desktop and there is generous space to the right (> 180px),
        // render tooltip to the right of the minimap track into the margin.
        const renderToRight = isDesktop && rightOffset > 180;
        
        const tooltipPositionStyle = renderToRight 
          ? {
              top: `${boundedTop}px`,
              left: `${typeof window !== 'undefined' ? window.innerWidth - rightOffset + 16 : 0}px`,
              right: 'auto',
              maxWidth: '260px'
            }
          : {
              top: `${boundedTop}px`,
              right: `${isDesktop ? rightOffset + 20 : 26}px`,
              maxWidth: `${typeof window !== 'undefined' ? Math.max(120, Math.min(250, window.innerWidth - (isDesktop ? rightOffset + 20 : 26) - 16)) : 250}px`
            };
        
        return (
          <div
            className="minimap-tooltip show"
            style={tooltipPositionStyle}
          >
            {hoveredHeader.title}
          </div>
        );
      })()}
    </>
  );
};

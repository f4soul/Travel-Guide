import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  BookOpen,
  Clock,
  Book,
  Search,
  Bookmark,
  MessageSquare,
  Map as MapIcon,
  MapPin,
  CloudSun,
  Maximize2,
  Minimize2,
  ChevronsUpDown,
  ChevronsDownUp,
  type LucideIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { inlineActionRight, inputClearBtn, panelSectionFade } from '../../lib/motionPresets';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { useUiStore, PanelType } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useScrollLock } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';
import { scrollToAndHighlight } from '../../lib/scroll';
import { resolveNoteSection } from '../../lib/sectionMatcher';

interface SidePanelProps {
  title: string;
  children: React.ReactNode;
}

const PANEL_ICONS: Record<NonNullable<PanelType>, LucideIcon> = {
  toc: Book,
  search: Search,
  bookmarks: Bookmark,
  notes: MessageSquare,
  map: MapIcon,
  weather: CloudSun,
};

const pluralizeRu = (n: number, one: string, few: string, many: string) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 19) return `${n} ${many}`;
  if (mod10 === 1) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
};

export const SidePanel = ({ title, children }: SidePanelProps) => {
  const activePanel = useUiStore((s) => s.activePanel);
  const closePanel = useUiStore((s) => s.closePanel);
  const openNotesList = useUiStore((s) => s.openNotesList);
  const activeNoteSection = useUiStore((s) => s.activeNoteSection);
  const notesSortOrder = useUiStore((s) => s.notesSortOrder);
  const setNotesSortOrder = useUiStore((s) => s.setNotesSortOrder);
  const notesSectionsCount = useUiStore((s) => s.notesSectionsCount);
  const headers = useUiStore((s) => s.headers);
  const tocFilterQuery = useUiStore((s) => s.tocFilterQuery);
  const setTocFilterQuery = useUiStore((s) => s.setTocFilterQuery);
  const tocAreAllExpanded = useUiStore((s) => s.tocAreAllExpanded);
  const tocExpandableCount = useUiStore((s) => s.tocExpandableCount);
  const tocToggleAll = useUiStore((s) => s.tocToggleAll);
  const searchQuery = useUiStore((s) => s.searchQuery);
  const setSearchQuery = useUiStore((s) => s.setSearchQuery);
  const isMapExpanded = useUiStore((s) => s.isMapExpanded);
  const toggleMapExpanded = useUiStore((s) => s.toggleMapExpanded);
  const bookmarksCount = useDataStore((s) => s.bookmarks.length);
  const mapLocationsCount = useDataStore((s) => s.notes.filter((n) => Boolean(n.location)).length);
  const isOpen = activePanel !== null;
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const [openSessionId, setOpenSessionId] = useState(0);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setOpenSessionId((s) => s + 1);
    }
  }
  const isDesktop = useIsDesktop();
  const panelRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const justOpenedRef = useRef<boolean>(false);

  const threadResolution = useMemo(() => {
    if (!activeNoteSection) return null;
    return resolveNoteSection(
      {
        sectionId: activeNoteSection.id,
        title: activeNoteSection.title,
        parentTitle: activeNoteSection.parentTitle,
      },
      headers
    );
  }, [activeNoteSection, headers]);

  const threadBreadcrumb = activeNoteSection?.breadcrumb || threadResolution?.breadcrumb;
  const isThreadOrphan = threadResolution?.isOrphan || false;
  const resolvedThreadSectionId = threadResolution?.resolvedId || activeNoteSection?.id;

  const handleNavigateToThreadSection = () => {
    if (!resolvedThreadSectionId) return;
    vibrate(8);
    if (!isDesktop) {
      closePanel();
      setTimeout(() => {
        scrollToAndHighlight(resolvedThreadSectionId, 100);
      }, 250);
    } else {
      scrollToAndHighlight(resolvedThreadSectionId, 100);
    }
  };

  useEffect(() => {
    if (activePanel === 'search') {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [activePanel]);

  // Keep last active content, title & panel key during closing animation to prevent blank screen or title jump
  const lastChildrenRef = useRef<React.ReactNode>(children);
  if (children) {
    lastChildrenRef.current = children;
  }
  const lastTitleRef = useRef<string>(title);
  if (title) {
    lastTitleRef.current = title;
  }
  const lastPanelRef = useRef<NonNullable<PanelType>>('toc');
  if (activePanel) {
    lastPanelRef.current = activePanel;
  }

  const displayTitle = title || lastTitleRef.current;
  const currentPanelKey = activePanel || lastPanelRef.current;
  const PanelIcon = PANEL_ICONS[currentPanelKey] || Book;
  const isMap = activePanel === 'map' || (!activePanel && lastPanelRef.current === 'map');

  // Prevent background scrolling for the mobile bottom sheet
  useScrollLock(isOpen && !isDesktop);

  // Mobile drag-to-dismiss state (< 768px)
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{
    y: number;
    x: number;
    time: number;
    pointerId: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setDragOffset(0);
      setIsDragging(false);
      dragStartRef.current = null;
    }
  }, [isOpen]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDesktop || !isOpen || isMap) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, textarea, select, [role="tab"]')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    dragStartRef.current = {
      y: e.clientY,
      x: e.clientX,
      time: performance.now(),
      pointerId: e.pointerId,
      active: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || e.pointerId !== start.pointerId) return;

    const deltaY = e.clientY - start.y;
    const deltaX = e.clientX - start.x;

    if (!start.active) {
      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 8) {
        dragStartRef.current = null;
        return;
      }
      if (deltaY > 5) {
        start.active = true;
        setIsDragging(true);
      } else {
        return;
      }
    }

    const clampedY = Math.max(0, deltaY);
    setDragOffset(clampedY);
  };

  const finishHeaderDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const start = dragStartRef.current;
    if (!start || e.pointerId !== start.pointerId) return;
    dragStartRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (!start.active) return;

    const deltaY = Math.max(0, e.clientY - start.y);
    const elapsed = Math.max(1, performance.now() - start.time);
    const velocity = deltaY / elapsed; // px per ms

    setIsDragging(false);
    if (!cancelled && (deltaY > 72 || (deltaY > 28 && velocity > 0.55))) {
      vibrate(8);
      setDragOffset(0);
      closePanel();
    } else {
      setDragOffset(0);
    }
  };

  // Desktop panels retain the legacy behavior: clicking outside closes the panel.
  useEffect(() => {
    if (!isOpen) return;
    justOpenedRef.current = true;
    const timer = setTimeout(() => {
      justOpenedRef.current = false;
    }, 0);

    const handleClickOutside = (event: MouseEvent) => {
      if (justOpenedRef.current) {
        justOpenedRef.current = false;
        return;
      }
      // On desktop pushed layout (>= 1024px), the panel is docked side-by-side with reading content.
      // Do not auto-close on text clicks so user can freely read and consult notes concurrently.
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) return;
      if (!isDesktop) return;
      const target = event.target as Node;
      const element = event.target as Element;
      if (
        panelRef.current?.contains(target) ||
        element.closest('[data-panel-navigation], .header-actions') ||
        !document.contains(target) // Ignore clicks on elements that were unmounted
      ) return;
      closePanel();
    };
    document.addEventListener('click', handleClickOutside);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside);
    };
  }, [isOpen, closePanel, isDesktop]);

  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const initialViewportHeightRef = useRef<number>(typeof window !== 'undefined' ? window.innerHeight : 0);

  // Track focused inputs inside the panel (critical for iOS PWA where visualViewport doesn't always diff window.innerHeight)
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      const type = (target as HTMLInputElement).type;
      if (tag === 'TEXTAREA' || (tag === 'INPUT' && type !== 'file' && type !== 'checkbox')) {
        setIsInputFocused(true);
      }
    };

    const handleFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        const tag = active?.tagName;
        const type = (active as HTMLInputElement)?.type;
        if (active && (tag === 'TEXTAREA' || (tag === 'INPUT' && type !== 'file' && type !== 'checkbox'))) {
          setIsInputFocused(true);
        } else {
          setIsInputFocused(false);
        }
      }, 50);
    };

    el.addEventListener('focusin', handleFocusIn);
    el.addEventListener('focusout', handleFocusOut);
    return () => {
      el.removeEventListener('focusin', handleFocusIn);
      el.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setIsInputFocused(false);
      setIsKeyboardOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    initialViewportHeightRef.current = window.innerHeight;
    if (isDesktop) {
      setIsKeyboardOpen(false);
    }
  }, [isDesktop]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;

    const onViewportChange = () => {
      if (!window.visualViewport) return;
      const vvHeight = window.visualViewport.height;
      setViewportHeight(vvHeight);

      if (!isDesktop && isOpen) {
        if (!isInputFocused) {
          initialViewportHeightRef.current = window.innerHeight;
          setIsKeyboardOpen(false);
          return;
        }

        const isKb = initialViewportHeightRef.current - vvHeight > 80;
        setIsKeyboardOpen(isKb);

        if (isKb) {
          window.scrollTo(0, 0);
        }
      } else {
        if (typeof window !== 'undefined') {
          initialViewportHeightRef.current = window.innerHeight;
        }
        setIsKeyboardOpen(false);
      }
    };

    onViewportChange();
    window.visualViewport.addEventListener('resize', onViewportChange);
    window.visualViewport.addEventListener('scroll', onViewportChange);
    return () => {
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('scroll', onViewportChange);
    };
  }, [isDesktop, isOpen, isInputFocused]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        if (document.querySelector('[data-modal-layer]')) return;
        closePanel();
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, closePanel]);

  // Строгая изоляция прокрутки колесом мыши / тачпадом внутри боковой панели и оверлея:
  // исключает одновременный скролл путеводителя под панелью на планшетах и десктопах
  useEffect(() => {
    if (!isOpen) return;
    const panelEl = panelRef.current;
    const overlayEl = overlayRef.current;

    const handleOverlayWheel = (e: WheelEvent) => {
      e.preventDefault();
    };

    const handlePanelWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !panelEl) return;

      // Карта сама обрабатывает колесо мыши для зума
      if (target.closest('.gm-style, .leaflet-container')) return;

      const isHorizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      let el: HTMLElement | null = target;

      while (el && el !== panelEl) {
        if (el.tagName === 'TEXTAREA' && !isHorizontal) {
          // Полностью изолируем колесо мыши внутри поля ввода заметки (со скрытым нативным скроллбаром),
          // чтобы ни один пиксель инерции или остатка шага колеса не уходил в документ путеводителя
          e.preventDefault();
          const maxScroll = el.scrollHeight - el.clientHeight;
          if (maxScroll > 0) {
            const deltaPx =
              e.deltaMode === 1
                ? e.deltaY * 20
                : e.deltaMode === 2
                  ? e.deltaY * el.clientHeight
                  : e.deltaY;
            el.scrollTop = Math.max(0, Math.min(maxScroll, el.scrollTop + deltaPx));
          }
          return;
        }

        if (isHorizontal) {
          if (el.scrollWidth > el.clientWidth + 1) {
            const overflowX = window.getComputedStyle(el).overflowX;
            if (overflowX === 'auto' || overflowX === 'scroll') {
              const maxScrollX = el.scrollWidth - el.clientWidth;
              const deltaPxX =
                e.deltaMode === 1
                  ? e.deltaX * 20
                  : e.deltaMode === 2
                    ? e.deltaX * el.clientWidth
                    : e.deltaX;
              if (e.deltaX < 0 && el.scrollLeft + deltaPxX <= 0) {
                e.preventDefault();
                el.scrollLeft = 0;
                return;
              }
              if (e.deltaX > 0 && el.scrollLeft + deltaPxX >= maxScrollX) {
                e.preventDefault();
                el.scrollLeft = maxScrollX;
                return;
              }
              return;
            }
          }
        } else {
          if (el.scrollHeight > el.clientHeight + 1) {
            const overflowY = window.getComputedStyle(el).overflowY;
            if (overflowY === 'auto' || overflowY === 'scroll') {
              const maxScrollY = el.scrollHeight - el.clientHeight;
              const deltaPxY =
                e.deltaMode === 1
                  ? e.deltaY * 20
                  : e.deltaMode === 2
                    ? e.deltaY * el.clientHeight
                    : e.deltaY;
              if (e.deltaY < 0 && el.scrollTop + deltaPxY <= 0) {
                e.preventDefault();
                el.scrollTop = 0;
                return;
              }
              if (e.deltaY > 0 && el.scrollTop + deltaPxY >= maxScrollY) {
                e.preventDefault();
                el.scrollTop = maxScrollY;
                return;
              }
              return;
            }
          }
        }
        el = el.parentElement;
      }

      // Если под курсором нет прокручиваемого контейнера (шапка, пустой экран, отступы формы) — блокируем прокрутку гида
      e.preventDefault();
    };

    panelEl?.addEventListener('wheel', handlePanelWheel, { passive: false });
    overlayEl?.addEventListener('wheel', handleOverlayWheel, { passive: false });

    return () => {
      panelEl?.removeEventListener('wheel', handlePanelWheel);
      overlayEl?.removeEventListener('wheel', handleOverlayWheel);
    };
  }, [isOpen]);

  const panelInlineStyle: React.CSSProperties | undefined = (() => {
    if (isOpen && !isDesktop && isKeyboardOpen && viewportHeight) {
      return {
        top: 0,
        bottom: 'auto',
        height: `${viewportHeight}px`,
        transform: 'translate3d(0, 0, 0)',
      };
    }
    if (isOpen && !isDesktop && dragOffset > 0) {
      return {
        transform: `translate3d(0, ${dragOffset}px, 0)`,
      };
    }
    return undefined;
  })();

  const backdropDynamicOpacity =
    isOpen && !isDesktop && dragOffset > 0
      ? Math.max(0.15, 1 - dragOffset / 320)
      : undefined;

  return (
    <>
      {/* Overlay: only on mobile (<768px) and portrait tablets (<1024px). On lg: (>=1024px) content is pushed smoothly without overlay */}
      {/* БЕЗ React onTouchMove+preventDefault: React вешает touchmove как passive (no-op + warning).
          Свайп по оверлею блокирует CSS touchAction: 'none' в style ниже. */}
      <div
        ref={overlayRef}
        className={`
          fixed inset-0 bg-black/50 backdrop-blur-[2px] z-[210] transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]
          ${isOpen ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'}
          md:z-[98] md:bg-black/20 md:backdrop-blur-none
          lg:hidden
        `}
        style={{
          touchAction: 'none',
          ...(backdropDynamicOpacity !== undefined
            ? { opacity: backdropDynamicOpacity, transition: 'none' }
            : {}),
        }}
        onClick={() => closePanel()}
      />

      {/* Panel Container — dynamically glued to visible viewport on mobile when keyboard opens */}
      <div
        ref={panelRef}
        aria-hidden={!isOpen}
        className={`side-panel ${isOpen ? 'is-open' : 'pointer-events-none'} ${isMap ? 'is-map' : ''} ${isMap && isMapExpanded ? 'is-map-expanded' : ''} ${isOpen && isKeyboardOpen ? 'keyboard-open' : ''} ${isDragging ? 'is-dragging' : ''}`}
        style={panelInlineStyle}
      >
        {/* Drag-interactive zone on mobile (pull-bar + header) */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={(e) => finishHeaderDrag(e, false)}
          onPointerCancel={(e) => finishHeaderDrag(e, true)}
          style={{ touchAction: 'none' }}
          className="shrink-0 select-none"
        >
          {/* Mobile Pull-bar indicator */}
          {!isMap && (
            <div
              className={`mobile-pull-bar w-10 h-1 rounded-full mx-auto mt-2 mb-1 md:hidden shrink-0 transition-colors ${
                isDragging ? 'bg-[var(--accent-color)]/70' : 'bg-[var(--border-color)]'
              }`}
            />
          )}

          <div
            className={`flex items-center justify-between px-3.5 sm:px-4 border-b border-[var(--border-color)]/70 bg-[var(--bg-color)] shrink-0 ${
              isMap
                ? 'pt-[env(safe-area-inset-top,0px)] h-[calc(var(--header-height)+env(safe-area-inset-top,0px))] md:pt-0 md:h-[56px] rounded-none'
                : 'py-2 md:h-[56px] md:py-0'
            }`}
          >
            <div className="flex items-center min-w-0 flex-1 mr-2 py-1 overflow-x-hidden">
              <AnimatePresence key={openSessionId} mode="wait" initial={false}>
                {currentPanelKey === 'toc' ? (
                  /* Unified Command Header: TOC Filter + Expand/Collapse All */
                  <motion.div
                    key="toc-unified-header"
                    {...panelSectionFade}
                    className="flex items-center w-full min-w-0"
                  >
                    <div className="relative flex-1 min-w-0 overflow-hidden rounded-xl">
                      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 inset-y-0 my-auto pointer-events-none opacity-75" />
                      <input
                        type="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck="false"
                        value={tocFilterQuery}
                        onChange={(e) => setTocFilterQuery(e.target.value)}
                        placeholder="Оглавление: главы и места…"
                        className="w-full h-9 pl-9 pr-8 bg-[var(--surface-color)] border border-[var(--border-color)] focus:border-[var(--accent-color)] rounded-xl text-[13px] text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors"
                      />
                      <AnimatePresence initial={false}>
                        {tocFilterQuery && (
                          <motion.button
                            key="clear-toc-filter"
                            {...inputClearBtn}
                            type="button"
                            onClick={() => {
                              vibrate(8);
                              setTocFilterQuery('');
                            }}
                            className="absolute right-1.5 inset-y-0 my-auto w-6 h-6 text-[var(--text-muted)] hover:text-[var(--text-color)] bg-transparent border-none cursor-pointer flex items-center justify-center rounded-full transition-colors"
                            aria-label="Очистить фильтр"
                          >
                            <X className="w-3.5 h-3.5" />
                          </motion.button>
                        )}
                      </AnimatePresence>
                    </div>

                    <AnimatePresence initial={false}>
                      {tocExpandableCount > 1 && !tocFilterQuery.trim() && tocToggleAll && (
                        <motion.div
                          key="toc-toggle-all-btn"
                          {...inlineActionRight}
                          className="overflow-hidden shrink-0 flex items-center"
                        >
                          <div className="pl-2 shrink-0 flex items-center">
                            <button
                              type="button"
                              onClick={tocToggleAll}
                              title={tocAreAllExpanded ? 'Свернуть все главы' : 'Развернуть все главы'}
                              aria-label={tocAreAllExpanded ? 'Свернуть все главы' : 'Развернуть все главы'}
                              className="w-9 h-9 rounded-xl bg-[var(--surface-color)] border border-[var(--border-color)] hover:border-[var(--border-hover)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors cursor-pointer shrink-0"
                            >
                              {tocAreAllExpanded ? (
                                <ChevronsDownUp className="w-4 h-4 text-[var(--accent-color)]" />
                              ) : (
                                <ChevronsUpDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                ) : currentPanelKey === 'search' ? (
                  /* Unified Command Header: Guide Full-Text Search */
                  <motion.div
                    key="search-unified-header"
                    {...panelSectionFade}
                    className="flex items-center gap-2 w-full min-w-0"
                  >
                    <div className="relative flex-1 min-w-0 overflow-hidden rounded-xl">
                      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 inset-y-0 my-auto pointer-events-none opacity-75" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        enterKeyHint="search"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck="false"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onFocus={() => {
                          if (!isDesktop && typeof window !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent)) {
                            setTimeout(() => {
                              window.scrollTo(0, 0);
                              document.body.scrollTop = 0;
                            }, 50);
                          }
                        }}
                        placeholder="Поиск по путеводителю…"
                        className="w-full h-9 pl-9 pr-8 bg-[var(--surface-color)] border border-[var(--border-color)] focus:border-[var(--accent-color)] rounded-xl text-[13px] text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors"
                      />
                      <AnimatePresence initial={false}>
                        {searchQuery && (
                          <motion.button
                            key="clear-guide-search"
                            {...inputClearBtn}
                            type="button"
                            onClick={() => {
                              vibrate(8);
                              setSearchQuery('');
                            }}
                            className="absolute right-1.5 inset-y-0 my-auto w-6 h-6 text-[var(--text-muted)] hover:text-[var(--text-color)] bg-transparent border-none cursor-pointer flex items-center justify-center rounded-full transition-colors"
                            title="Очистить поиск"
                            aria-label="Очистить поиск"
                          >
                            <X className="w-3.5 h-3.5" />
                          </motion.button>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                ) : currentPanelKey === 'notes' && !activeNoteSection ? (
                  /* Unified Command Header: Notes List Switcher (Mobile & Desktop) */
                  <motion.div
                    key="notes-list-unified-header"
                    {...panelSectionFade}
                    className="flex items-center justify-between w-full min-w-0"
                  >
                    <SegmentedTabs
                      size="sm"
                      fullWidth={false}
                      value={notesSortOrder}
                      onChange={setNotesSortOrder}
                      options={[
                        { value: 'guide', label: 'По гиду', icon: <BookOpen className="w-3.5 h-3.5" /> },
                        { value: 'recent', label: 'Недавние', icon: <Clock className="w-3.5 h-3.5" /> },
                      ]}
                    />

                    <span className="text-[11px] text-[var(--text-muted)] font-medium whitespace-nowrap ml-2 tabular-nums">
                      {pluralizeRu(notesSectionsCount, 'раздел', 'раздела', 'разделов')}
                    </span>
                  </motion.div>
                ) : currentPanelKey === 'notes' && activeNoteSection ? (
                  /* Unified Command Header: Notes Thread (Back + Chapter Title + Jump to Guide) */
                  <motion.div
                    key={`notes-thread-header-${activeNoteSection.id}`}
                    {...panelSectionFade}
                    className="flex items-center justify-between gap-2 w-full min-w-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        vibrate(10);
                        openNotesList();
                      }}
                      className="flex items-center gap-2 bg-transparent border-none p-0 text-left cursor-pointer hover:opacity-85 active:opacity-75 transition-opacity min-w-0 flex-1"
                      title="Вернуться к списку заметок"
                    >
                      <span className="w-8 h-8 rounded-xl bg-[var(--surface-color)] border border-[var(--border-color)] flex items-center justify-center shrink-0 text-[var(--accent-color)]">
                        <ChevronLeft className="w-4 h-4 stroke-[2.4]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold leading-none truncate">
                          {threadBreadcrumb || 'Заметки к главе'}
                        </div>
                        <div className="text-[13px] font-bold text-[var(--text-color)] truncate mt-0.5 leading-tight">
                          {activeNoteSection.title}
                        </div>
                      </div>
                    </button>

                    {!isThreadOrphan && (
                      <button
                        type="button"
                        onClick={handleNavigateToThreadSection}
                        title="Перейти к главе в путеводителе"
                        className="h-8 px-2.5 rounded-xl bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/25 hover:bg-[var(--accent-color)]/20 text-[var(--accent-color)] text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>К главе</span>
                      </button>
                    )}
                  </motion.div>
                ) : (
                  /* Other Panels: Bookmarks, Map, Weather */
                  <motion.div
                    key={`panel-header-${currentPanelKey}`}
                    {...panelSectionFade}
                    className="flex items-center gap-2.5 min-w-0"
                  >
                    <span
                      aria-hidden
                      className="w-7 h-7 rounded-lg bg-[var(--highlight-bg)] border border-[var(--accent-color)]/20 flex items-center justify-center shrink-0 text-[var(--accent-color)]"
                    >
                      <PanelIcon className="w-3.5 h-3.5 stroke-[2.2]" />
                    </span>
                    <h2 className="text-base md:text-[15px] font-bold tracking-tight m-0 text-[var(--text-color)] leading-none truncate">
                      {displayTitle}
                    </h2>
                    {currentPanelKey === 'bookmarks' && bookmarksCount > 0 && (
                      <span className="nomadic-count-badge bg-[var(--highlight-bg)] text-[var(--accent-color)] border border-[color-mix(in_srgb,var(--accent-color)_20%,transparent)]"><span>{bookmarksCount}</span></span>
                    )}
                    {currentPanelKey === 'map' && mapLocationsCount > 0 && (
                      <span className="nomadic-count-badge bg-[var(--highlight-bg)] text-[var(--accent-color)] border border-[color-mix(in_srgb,var(--accent-color)_20%,transparent)]"><span>{mapLocationsCount}</span></span>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="flex items-center gap-1 -mr-1 shrink-0">
              {currentPanelKey === 'map' && (
                <button
                  type="button"
                  onClick={() => {
                    vibrate(8);
                    toggleMapExpanded();
                  }}
                  aria-label={isMapExpanded ? 'Компактная карта' : 'Широкая карта'}
                  title={isMapExpanded ? 'Компактный размер' : 'Расширить карту'}
                  className="hidden md:flex w-9 h-9 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--surface-color)] active:scale-95 rounded-xl transition-all border border-transparent hover:border-[var(--border-color)] bg-transparent cursor-pointer shrink-0"
                >
                  {isMapExpanded ? (
                    <Minimize2 className="w-4 h-4 stroke-[2.1]" />
                  ) : (
                    <Maximize2 className="w-4 h-4 stroke-[2.1]" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => closePanel()}
                aria-label="Закрыть панель"
                className="w-9 h-9 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--surface-color)] active:scale-95 rounded-xl transition-all border border-transparent hover:border-[var(--border-color)] bg-transparent cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 stroke-[2.2]" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 flex flex-col overflow-hidden relative">
          {children || lastChildrenRef.current}
        </div>
      </div>
    </>
  );
};

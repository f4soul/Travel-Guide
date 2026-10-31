import { useEffect, useRef, useState } from 'react';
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
  CloudSun,
  Maximize2,
  Minimize2,
  type LucideIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { panelSectionFade } from '../../lib/motionPresets';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { useUiStore, PanelType } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useScrollLock } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';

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
  const isMapExpanded = useUiStore((s) => s.isMapExpanded);
  const toggleMapExpanded = useUiStore((s) => s.toggleMapExpanded);
  const bookmarksCount = useDataStore((s) => s.bookmarks.length);
  const mapLocationsCount = useDataStore((s) => s.notes.filter((n) => Boolean(n.location)).length);
  const isOpen = activePanel !== null;
  const isDesktop = useIsDesktop();
  const panelRef = useRef<HTMLDivElement>(null);
  const justOpenedRef = useRef<boolean>(false);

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
      <div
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
        onTouchMove={(e) => {
          if (isOpen) {
            e.preventDefault();
          }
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
            className={`flex items-center justify-between px-4 md:px-5 border-b border-[var(--border-color)] bg-[var(--bg-color)] shrink-0 ${
              isMap
                ? 'pt-[env(safe-area-inset-top,0px)] h-[calc(var(--header-height)+env(safe-area-inset-top,0px))] md:pt-0 md:h-[56px] rounded-none'
                : 'py-1.5 md:h-[56px] md:py-0'
            }`}
          >
            <div className="flex items-center min-w-0 flex-1 mr-2 overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                {isDesktop && currentPanelKey === 'notes' && !activeNoteSection ? (
                  <motion.div
                    key="notes-desktop-tabs"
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
                ) : currentPanelKey === 'notes' ? (
                  /* Notes Header (Mobile and Desktop Thread): Stable persistent label with smooth chevron reveal */
                  <motion.div
                    key="notes-header"
                    {...panelSectionFade}
                    className="flex items-center justify-between w-full min-w-0"
                  >
                    <button
                      type="button"
                      onClick={activeNoteSection ? () => { vibrate(10); openNotesList(); } : undefined}
                      disabled={!activeNoteSection}
                      className={`flex items-center gap-2 bg-transparent border-none p-0 text-left transition-colors duration-200 min-w-0 ${
                        activeNoteSection
                          ? 'cursor-pointer text-[var(--accent-color)] hover:opacity-80 active:opacity-70'
                          : 'cursor-default text-[var(--text-color)] pointer-events-none'
                      }`}
                      title={activeNoteSection ? 'Вернуться к списку заметок' : undefined}
                    >
                      {activeNoteSection ? (
                        <span className="w-7 h-7 rounded-lg bg-[var(--highlight-bg)] border border-[var(--accent-color)]/25 flex items-center justify-center shrink-0 text-[var(--accent-color)]">
                          <ChevronLeft className="w-4 h-4 stroke-[2.4]" />
                        </span>
                      ) : (
                        <span
                          aria-hidden
                          className="w-7 h-7 rounded-lg bg-[var(--highlight-bg)] border border-[var(--accent-color)]/20 flex items-center justify-center shrink-0 text-[var(--accent-color)]"
                        >
                          <MessageSquare className="w-3.5 h-3.5 stroke-[2.2]" />
                        </span>
                      )}
                      <h2 className="text-base md:text-[15px] font-bold tracking-tight m-0 leading-none truncate flex items-center gap-2">
                        <span>Заметки</span>
                      </h2>
                    </button>

                    {!activeNoteSection && notesSectionsCount > 0 && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--highlight-bg)] text-[var(--accent-color)] tabular-nums shrink-0 ml-2">
                        {notesSectionsCount}
                      </span>
                    )}
                  </motion.div>
                ) : (
                  /* Other Panels: Toc, Bookmarks, Search, Map, Weather */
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
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--highlight-bg)] text-[var(--accent-color)] tabular-nums shrink-0">
                        {bookmarksCount}
                      </span>
                    )}
                    {currentPanelKey === 'map' && mapLocationsCount > 0 && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--highlight-bg)] text-[var(--accent-color)] tabular-nums shrink-0">
                        {mapLocationsCount}
                      </span>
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
                  className="hidden md:flex w-8 h-8 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] active:scale-95 rounded-xl transition-all border border-transparent hover:border-[var(--border-color)] bg-transparent cursor-pointer shrink-0"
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
                className="w-8 h-8 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] active:scale-95 rounded-xl transition-all border border-transparent hover:border-[var(--border-color)] bg-transparent cursor-pointer shrink-0"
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


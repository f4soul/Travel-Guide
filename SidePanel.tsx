import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, BookOpen, Clock } from 'lucide-react';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { useUiStore } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useScrollLock } from '../../hooks/useScrollLock';
import { vibrate } from '../../lib/haptics';

interface SidePanelProps {
  title: string;
  children: React.ReactNode;
}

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
  const bookmarksCount = useDataStore((s) => s.bookmarks.length);
  const isOpen = activePanel !== null;
  const isDesktop = useIsDesktop();
  const panelRef = useRef<HTMLDivElement>(null);
  const justOpenedRef = useRef<boolean>(false);

  // Keep last active content & title during closing animation to prevent blank screen or title jump
  const lastChildrenRef = useRef<React.ReactNode>(children);
  if (children) {
    lastChildrenRef.current = children;
  }
  const lastTitleRef = useRef<string>(title);
  if (title) {
    lastTitleRef.current = title;
  }
  const displayTitle = title || lastTitleRef.current;
  const isMap = activePanel === 'map' || (!activePanel && lastTitleRef.current === 'Карта');

  // Prevent background scrolling for the mobile bottom sheet
  useScrollLock(isOpen && !isDesktop);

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
    if (typeof window === 'undefined' || !window.visualViewport) return;

    const onViewportChange = () => {
      if (!window.visualViewport) return;
      const vvHeight = window.visualViewport.height;
      setViewportHeight(vvHeight);

      if (!isDesktop) {
        if (!isInputFocused && window.innerHeight > initialViewportHeightRef.current) {
          initialViewportHeightRef.current = window.innerHeight;
        }

        const isHeightReduced = initialViewportHeightRef.current - vvHeight > 120;
        const isKb = isHeightReduced || (isInputFocused && initialViewportHeightRef.current - vvHeight > 60);

        setIsKeyboardOpen(isKb);

        if (isKb && isOpen) {
          window.scrollTo(0, 0);
        }
      } else {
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
        style={{ touchAction: 'none' }}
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
        className={`side-panel ${isOpen ? 'is-open' : ''} ${isMap ? 'is-map' : ''} ${isKeyboardOpen ? 'keyboard-open' : ''}`}
        style={
          !isDesktop && isKeyboardOpen && viewportHeight
            ? {
                top: 0,
                bottom: 'auto',
                height: `${viewportHeight}px`,
                transform: 'translate3d(0, 0, 0)',
              }
            : undefined
        }
      >
        {/* Mobile Pull-bar indicator */}
        {!isMap && (
          <div className="mobile-pull-bar w-10 h-1 bg-[var(--border-color)] rounded-full mx-auto mt-2 mb-1 md:hidden shrink-0" />
        )}
        
        <div 
          className={`flex items-center justify-between px-4 md:px-5 border-b border-[var(--border-color)] bg-[var(--bg-color)] shrink-0 ${
            isMap 
              ? 'pt-[env(safe-area-inset-top,0px)] h-[calc(var(--header-height)+env(safe-area-inset-top,0px))] md:pt-0 md:h-[56px] rounded-none' 
              : 'py-1.5 md:h-[56px] md:py-0'
          }`}
          style={{ touchAction: 'none' }}
          onTouchMove={(e) => {
            if (!isDesktop) {
              e.preventDefault();
            }
          }}
        >
          <div className="flex items-center min-w-0 flex-1 mr-2 overflow-hidden">
            {isDesktop && activePanel === 'notes' && !activeNoteSection ? (
              <div className="flex items-center justify-between w-full min-w-0">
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

                <span className="text-[11px] text-[var(--text-muted)] font-medium whitespace-nowrap ml-2">
                  {pluralizeRu(notesSectionsCount, 'раздел', 'раздела', 'разделов')}
                </span>
              </div>
            ) : activePanel === 'notes' ? (
              /* Notes Header (Mobile and Desktop Thread): Stable persistent label with smooth chevron reveal, zero unmount flicker */
              <button
                type="button"
                onClick={activeNoteSection ? () => { vibrate(10); openNotesList(); } : undefined}
                disabled={!activeNoteSection}
                className={`flex items-center gap-1 bg-transparent border-none p-0 text-left transition-colors duration-200 min-w-0 ${
                  activeNoteSection 
                    ? 'cursor-pointer text-[var(--accent-color)] hover:opacity-80 active:opacity-70' 
                    : 'cursor-default text-[var(--text-color)] pointer-events-none'
                }`}
                title={activeNoteSection ? 'Вернуться к списку заметок' : undefined}
              >
                <div 
                  className={`flex items-center justify-end shrink-0 overflow-hidden ${
                    activeNoteSection ? 'w-5 -ml-1 mr-0.5' : 'w-0 ml-0 mr-0'
                  }`}
                  aria-hidden={!activeNoteSection}
                >
                  <ChevronLeft 
                    className={`w-5 h-5 shrink-0 text-[var(--accent-color)] transition-opacity duration-150 ${
                      activeNoteSection ? 'opacity-100' : 'opacity-0'
                    }`} 
                  />
                </div>
                <h2 className="text-lg md:text-[15px] font-bold m-0 leading-none truncate flex items-center gap-2">
                  <span>Заметки</span>
                </h2>
              </button>
            ) : (
              /* Other Panels: Toc, Bookmarks, Search, Map, Weather */
              <h2 className="text-lg md:text-[15px] font-bold m-0 text-[var(--text-color)] leading-none truncate flex items-center gap-2">
                <span>{displayTitle}</span>
                {isDesktop && activePanel === 'bookmarks' && bookmarksCount > 0 && (
                  <span className="text-[12px] font-normal text-[var(--text-muted)]">· {bookmarksCount}</span>
                )}
              </h2>
            )}
          </div>
          <button 
            onClick={() => closePanel()}
            aria-label="Закрыть панель"
            className="p-2 -mr-2 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] rounded-xl transition-colors border-none bg-transparent cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 flex flex-col overflow-hidden relative">
          {children || lastChildrenRef.current}
        </div>
      </div>
    </>
  );
};

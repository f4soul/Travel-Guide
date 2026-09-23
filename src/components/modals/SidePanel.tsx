import { useEffect, useRef } from 'react';
import { X, ChevronLeft, BookOpen, Clock } from 'lucide-react';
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

      {/* Panel Container */}
      <div ref={panelRef} className={`side-panel ${isOpen ? 'is-open' : ''} ${isMap ? 'is-map' : ''}`}>
        
        <div 
          className={`flex items-center justify-between px-4 md:px-5 border-b border-[var(--border-color)] bg-[var(--bg-color)] shrink-0 ${
            isMap 
              ? 'pt-[env(safe-area-inset-top,0px)] h-[calc(var(--header-height)+env(safe-area-inset-top,0px))] md:pt-0 md:h-[56px] rounded-none' 
              : 'h-[var(--header-height)] md:h-[56px] rounded-t-[20px] md:rounded-none'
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
                <div className="inline-flex p-0.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-lg gap-0.5 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setNotesSortOrder('guide')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer border-none ${
                      notesSortOrder === 'guide'
                        ? 'bg-[var(--bg-color)] text-[var(--accent-color)] font-semibold shadow-xs'
                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-color)] font-medium'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>По гиду</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesSortOrder('recent')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer border-none ${
                      notesSortOrder === 'recent'
                        ? 'bg-[var(--bg-color)] text-[var(--accent-color)] font-semibold shadow-xs'
                        : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-color)] font-medium'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Недавние</span>
                  </button>
                </div>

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
                <h2 className="text-[17px] md:text-[15px] font-bold m-0 leading-none truncate flex items-center gap-2">
                  <span>Заметки</span>
                </h2>
              </button>
            ) : (
              /* Other Panels: Toc, Bookmarks, Search, Map, Weather */
              <h2 className="text-[17px] md:text-[15px] font-bold m-0 text-[var(--text-color)] leading-none truncate flex items-center gap-2">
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
            className="w-9 h-9 p-0 flex items-center justify-center rounded-full hover:bg-[var(--surface-color)] active:scale-95 text-[var(--text-muted)] hover:text-[var(--text-color)] transition-all border-none bg-transparent cursor-pointer shrink-0"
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

import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bookmark, MessageSquarePlus, Pencil, Compass, X } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useAppStore } from '../../store/useAppStore';
import { showToast } from '../../lib/toast';
import { vibrate } from '../../lib/haptics';

export const FloatingSectionToast: React.FC = () => {
  const floatingSection = useUiStore((s) => s.floatingSection);
  const setFloatingSection = useUiStore((s) => s.setFloatingSection);
  const openNoteThread = useUiStore((s) => s.openNoteThread);
  const openGuideEditor = useUiStore((s) => s.openGuideEditor);
  const toggleBookmark = useDataStore((s) => s.toggleBookmark);
  const bookmarks = useDataStore((s) => s.bookmarks);
  const notes = useDataStore((s) => s.notes);
  const tripCode = useAppStore((s) => s.tripCode);
  const canEditGuide = Boolean(tripCode);

  const isBookmarked = floatingSection
    ? bookmarks.some((b) => b.sectionId === floatingSection.id || (b.title && b.title === floatingSection.title))
    : false;

  const noteCount = floatingSection
    ? notes.filter((n) => n.sectionId === floatingSection.id).length
    : 0;

  const startScrollYRef = useRef(0);

  useEffect(() => {
    if (!floatingSection) return;
    startScrollYRef.current = window.scrollY;

    const handleScroll = () => {
      if (Math.abs(window.scrollY - startScrollYRef.current) > 48) {
        setFloatingSection(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFloatingSection(null);
      }
    };

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Don't close if tapping a heading (it will toggle/switch the section)
      if (target.closest('[role="toolbar"], h1, h2, h3, h4')) {
        return;
      }
      // Don't close on interactions with navigation chrome: рельса/пилюля, нижняя навигация,
      // свайп-зоны и сама панель — тап по ним не должен гасить тост посреди жеста
      if (target.closest('.minimap, [data-minimap-pill], [data-panel-navigation], [data-no-swipe="true"], .side-panel, header')) {
        return;
      }
      setFloatingSection(null);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('click', handleClickOutside);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('click', handleClickOutside);
    };
  }, [floatingSection, setFloatingSection]);

  return (
    <AnimatePresence>
      {floatingSection && (
        <motion.div
          key="floating-section-toast"
          initial={{ opacity: 0, y: 16, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
          role="toolbar"
          aria-label="Действия с разделом"
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[95] left-1/2 -translate-x-1/2 bottom-[calc(82px+env(safe-area-inset-bottom,0px))] w-[calc(100%-24px)] max-w-sm md:hidden pointer-events-auto"
        >
          <div className="flex flex-col gap-1.5 p-2 rounded-2xl bg-[var(--surface-color)]/96 backdrop-blur-md border border-[var(--border-color)] shadow-xl text-xs">
            {/* Line 1: Section title and close button */}
            <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
              <div className="flex items-center gap-1.5 min-w-0 text-[11.5px] font-medium text-[var(--text-muted)] truncate">
                <Compass className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span className="truncate">{floatingSection.title}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  vibrate(8);
                  setFloatingSection(null);
                }}
                className="w-5 h-5 flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors border-none bg-transparent cursor-pointer p-0 shrink-0"
                title="Закрыть"
                aria-label="Закрыть"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Thin subtle horizontal divider */}
            <div className="h-px bg-[var(--border-color)]/60 my-0.5" />

            {/* Line 2: Action buttons row */}
            <div className="flex items-center gap-1.5">
              {/* Bookmark button */}
              <button
                type="button"
                onClick={() => {
                  vibrate(15);
                  toggleBookmark(floatingSection.id, floatingSection.title);
                  showToast(isBookmarked ? 'Удалено из закладок' : 'Добавлено в закладки');
                }}
                className={`flex-1 h-[34px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer border-none ${
                  isBookmarked
                    ? 'bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]'
                    : 'bg-[var(--highlight-bg)] text-[var(--text-color)] active:scale-95'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 shrink-0 ${isBookmarked ? 'fill-[var(--accent-gold)]' : ''}`} />
                <span className="whitespace-nowrap">{isBookmarked ? 'В закладках' : 'Закладка'}</span>
              </button>

              {/* Notes button */}
              <button
                type="button"
                onClick={() => {
                  vibrate(12);
                  const target = floatingSection;
                  setFloatingSection(null);
                  openNoteThread({
                    id: target.id,
                    legacyId: target.legacyId,
                    flatId: target.flatId,
                    title: target.title,
                    parentTitle: target.parentTitle,
                  });
                }}
                className={`flex-1 relative h-[34px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer border-none ${
                  noteCount > 0
                    ? 'bg-[var(--accent-color)]/15 text-[var(--accent-color)]'
                    : 'bg-[var(--highlight-bg)] text-[var(--text-color)] active:scale-95'
                }`}
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">Заметки</span>
                {noteCount > 0 && (
                  <span className="nomadic-count-badge min-w-[18px] h-[18px] text-[10px] bg-[var(--accent-color)] text-white font-bold ml-0.5">
                    <span>{noteCount > 9 ? '9+' : noteCount}</span>
                  </span>
                )}
              </button>

              {/* Edit button (if author/canEditGuide && level <= 3) */}
              {canEditGuide && floatingSection.level <= 3 && (
                <button
                  type="button"
                  onClick={() => {
                    vibrate(12);
                    const target = floatingSection;
                    setFloatingSection(null);
                    openGuideEditor({ title: target.title, level: target.level });
                  }}
                  className="h-[34px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold bg-[var(--highlight-bg)] text-[var(--accent-color)] active:scale-95 transition-all cursor-pointer border-none shrink-0"
                  title="Редактировать раздел"
                  aria-label="Редактировать раздел"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Править</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

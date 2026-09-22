import { motion, AnimatePresence } from 'framer-motion';
import { useDataStore, isItemOwner } from '../../store/useDataStore';
import { useUiStore } from '../../store/useUiStore';
import { useAppStore } from '../../store/useAppStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { Trash2, Bookmark } from 'lucide-react';
import { showToast } from '../../lib/toast';
import { scrollToAndHighlight } from '../../lib/scroll';
import { resolveBookmarkSection } from '../../lib/sectionMatcher';

export const BookmarksPanel = () => {
  const { bookmarks, toggleBookmark } = useDataStore();
  const headers = useUiStore((s) => s.headers);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const { userUid, userName, userColor } = useAppStore();
  const isDesktop = useIsDesktop();

  const handleScrollTo = (sectionId: string) => {
    if (!isDesktop) {
      setActivePanel(null);
      setTimeout(() => {
        scrollToAndHighlight(sectionId, 100);
      }, 250);
    } else {
      scrollToAndHighlight(sectionId, 100);
    }
  };

  if (bookmarks.length === 0) {
    return (
      <div className="text-center py-12 px-6 text-[var(--text-muted)] flex flex-col items-center justify-center my-auto">
        <Bookmark className="w-12 h-12 mb-3.5 opacity-20" />
        <p className="text-sm font-semibold text-[var(--text-color)]">У вас пока нет закладок</p>
        <p className="text-xs opacity-75 mt-1.5 max-w-[240px] leading-relaxed">
          Нажмите на иконку закладки рядом с заголовком в тексте.
        </p>
      </div>
    );
  }

  return (
    <ul className="list-none p-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] m-0 h-full overflow-y-auto panel-content-scroll flex flex-col gap-3">
      <AnimatePresence initial={false}>
        {bookmarks.map((bookmark) => {
          const isOwner = isItemOwner(bookmark, userUid, userName);
          const resolved = resolveBookmarkSection(bookmark, headers);
          const targetId = resolved.resolvedId;
          const authorLetter = (bookmark.authorName || 'А').charAt(0).toUpperCase();
          const avatarColor = bookmark.authorColor || (isOwner ? userColor || 'var(--accent-gold)' : '#9ca3af');
          
          return (
            <motion.li 
              key={bookmark.id} 
              layout
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
              onClick={() => handleScrollTo(targetId)}
              className="group bg-[var(--bg-color)] border border-[var(--border-color)] rounded-lg p-4 flex flex-col gap-2.5 cursor-pointer transition-colors duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:border-[var(--accent-color)] hover:shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden"
            >
            <div className="flex justify-between items-start gap-3">
              <div className="text-left font-semibold text-[14px] leading-tight text-[var(--text-color)] group-hover:text-[var(--accent-color)] transition-colors flex-1 flex items-start gap-3 m-0 p-0 bg-transparent border-none">
                <div 
                  className="w-6 h-6 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs"
                  style={{ backgroundColor: avatarColor }}
                  title={bookmark.authorName}
                >
                  {authorLetter}
                </div>
                <div className="flex-1 mt-0.5 min-w-0">
                  <span className="block truncate">{resolved.resolvedTitle || bookmark.title}</span>
                  {resolved.breadcrumb && (
                    <span className="block text-[11px] font-normal text-[var(--text-muted)] mt-0.5 truncate">
                      {resolved.breadcrumb}
                    </span>
                  )}
                  {resolved.isOrphan && (
                    <span className="inline-flex items-center text-[11px] font-medium text-amber-500/90 mt-1">
                      Раздел изменен или удален
                    </span>
                  )}
                </div>
              </div>
              
              {isOwner && (
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    const sectionId = bookmark.sectionId || bookmark.id.split('_')[0];
                    toggleBookmark(sectionId, bookmark.title);
                    showToast('Удалено из закладок');
                  }}
                  className="p-1 -mt-1 -mr-1 rounded-full text-[var(--text-muted)] hover:bg-[var(--highlight-bg)] hover:text-[var(--accent-color)] transition-colors shrink-0 bg-transparent border-none flex items-center justify-center cursor-pointer relative z-10"
                  aria-label="Удалить закладку"
                >
                  <Trash2 className="w-[18px] h-[18px]" />
                </button>
              )}
            </div>
            <div className="flex justify-between items-center text-xs text-[var(--text-muted)]">
              <span>{bookmark.authorName}</span>
              <span>
                {new Date(bookmark.createdAt).toLocaleDateString('ru-RU', {
                  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
                })}
              </span>
            </div>
          </motion.li>
        );
      })}
      </AnimatePresence>
    </ul>
  );
};

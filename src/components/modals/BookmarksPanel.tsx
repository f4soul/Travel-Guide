import { motion, AnimatePresence } from 'framer-motion';
import { useDataStore, isItemOwner } from '../../store/useDataStore';
import { useUiStore } from '../../store/useUiStore';
import { useAppStore } from '../../store/useAppStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { Trash2, Bookmark, AlertTriangle, ArrowUpRight } from 'lucide-react';
import { showToast } from '../../lib/toast';
import { scrollToAndHighlight } from '../../lib/scroll';
import { resolveBookmarkSection } from '../../lib/sectionMatcher';
import { vibrate } from '../../lib/haptics';

export const BookmarksPanel = () => {
  const { bookmarks, toggleBookmark } = useDataStore();
  const headers = useUiStore((s) => s.headers);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const { userUid, userName, userColor } = useAppStore();
  const isDesktop = useIsDesktop();

  const handleScrollTo = (sectionId: string) => {
    vibrate(8);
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
    <ul className="list-none px-3.5 sm:px-4 pt-3 pb-[calc(24px+env(safe-area-inset-bottom,0px))] m-0 h-full overflow-y-auto panel-content-scroll flex flex-col gap-2.5">
      <AnimatePresence initial={false} mode="popLayout">
        {bookmarks.map((bookmark) => {
          const isOwner = isItemOwner(bookmark, userUid, userName);
          const resolved = resolveBookmarkSection(bookmark, headers);
          const targetId = resolved.resolvedId;
          const displayTitle = resolved.resolvedTitle || bookmark.title;
          const authorLetter = (bookmark.authorName || 'А').charAt(0).toUpperCase();
          const avatarColor =
            bookmark.authorColor || (isOwner ? userColor || 'var(--accent-gold)' : '#9ca3af');

          return (
            <motion.li
              key={bookmark.id}
              layout="position"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{
                opacity: 0,
                y: -6,
                transition: { duration: 0.15, ease: 'easeOut' },
              }}
              transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }}
              onClick={() => handleScrollTo(targetId)}
              className="shrink-0 group bg-[var(--surface-color)] border border-[var(--border-color)] hover:border-[var(--border-hover)] rounded-xl p-3.5 sm:p-4 flex flex-col gap-2 cursor-pointer transition-[border-color,background-color,box-shadow] duration-200 hover:shadow-2xs"
            >
              {/* Верхняя строка: хлебные крошки раздела (если есть) + кнопка удаления */}
              {(resolved.breadcrumb || resolved.isOrphan) && (
                <div className="flex items-center justify-between gap-2 min-w-0">
                  {resolved.isOrphan ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-500 min-w-0 truncate">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">Раздел изменён или удалён</span>
                    </span>
                  ) : (
                    <span
                      className="text-[11px] font-medium text-[var(--text-muted)] leading-snug truncate flex-1 min-w-0"
                      title={resolved.breadcrumb}
                    >
                      {resolved.breadcrumb}
                    </span>
                  )}

                  {isOwner && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        vibrate(8);
                        const sectionId = bookmark.sectionId || bookmark.id.split('_')[0];
                        toggleBookmark(sectionId, bookmark.title);
                        showToast('Удалено из закладок');
                      }}
                      className="w-7 h-7 -my-1 -mr-1 rounded-lg text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500 transition-colors shrink-0 bg-transparent border-none flex items-center justify-center cursor-pointer relative z-10"
                      aria-label="Удалить закладку"
                      title="Удалить закладку"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Основной заголовок закладки (до 2 строк без жёсткой обрезки в 1 строку) */}
              <div className="flex items-start justify-between gap-2.5 min-w-0">
                <h4
                  className="font-bold text-[14px] sm:text-[15px] leading-snug text-[var(--text-color)] group-hover:text-[var(--accent-color)] transition-colors m-0 line-clamp-2 break-words flex-1 min-w-0"
                  title={displayTitle}
                >
                  {displayTitle}
                </h4>

                {!resolved.breadcrumb && !resolved.isOrphan ? (
                  isOwner ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        vibrate(8);
                        const sectionId = bookmark.sectionId || bookmark.id.split('_')[0];
                        toggleBookmark(sectionId, bookmark.title);
                        showToast('Удалено из закладок');
                      }}
                      className="w-7 h-7 -mt-0.5 -mr-1 rounded-lg text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-500 transition-colors shrink-0 bg-transparent border-none flex items-center justify-center cursor-pointer relative z-10"
                      aria-label="Удалить закладку"
                      title="Удалить закладку"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <ArrowUpRight className="w-4 h-4 text-[var(--text-muted)]/60 group-hover:text-[var(--accent-color)] transition-colors shrink-0 mt-0.5" />
                  )
                ) : null}
              </div>

              {/* Нижняя строка метаданных: Аватар + Имя автора слева, Дата/время справа */}
              <div className="flex items-center justify-between gap-2 pt-2 mt-0.5 border-t border-[var(--border-color)]/50 text-[11px] text-[var(--text-muted)]">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-5 h-5 rounded-full text-white font-bold text-[10px] flex items-center justify-center shrink-0 shadow-2xs select-none"
                    style={{ backgroundColor: avatarColor }}
                    title={bookmark.authorName}
                  >
                    {authorLetter}
                  </div>
                  <span className="font-medium text-[var(--text-color)]/85 truncate">
                    {bookmark.authorName}
                  </span>
                </div>

                <span className="tabular-nums whitespace-nowrap shrink-0">
                  {new Date(bookmark.createdAt).toLocaleDateString('ru-RU', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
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

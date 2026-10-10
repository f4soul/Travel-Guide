import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { useUiStore, HeaderItem } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { List, ChevronDown, ArrowUpToLine, ArrowUpRight } from 'lucide-react';
import { scrollToAndHighlight } from '../../lib/scroll';
import { vibrate } from '../../lib/haptics';

export interface ChapterSection {
  id: string;
  title: string;
  level: number;
  item: HeaderItem;
  items: HeaderItem[]; // H3 items under this H2
}

export interface ChapterGroup {
  id: string;
  title: string;
  level: number;
  item: HeaderItem;
  sections: ChapterSection[];
  totalItemsCount: number;
}

const pluralizeRu = (n: number, one: string, few: string, many: string) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 19) return `${n} ${many}`;
  if (mod10 === 1) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
};

/**
 * Intelligent hierarchical grouping of Markdown headers.
 * Filters out H4 micro-tags from TOC to keep the structure clear and readable.
 * Groups H2 categories and nested H3 locations under top-level H1 chapters.
 */
function buildChapterGroups(rawHeaders: HeaderItem[]): {
  groups: ChapterGroup[];
  chapterLevel: number;
} {
  // Only include semantic outline levels: H1, H2, H3 (exclude H4 micro-labels)
  const headers = rawHeaders.filter((h) => h.level <= 3);
  if (!headers || headers.length === 0) {
    return { groups: [], chapterLevel: 1 };
  }

  const h1Count = headers.filter((h) => h.level === 1).length;
  const h2Count = headers.filter((h) => h.level === 2).length;

  let chapterLevel = 1;
  let hasSoloTitleH1 = false;

  if (h1Count > 1) {
    chapterLevel = 1;
  } else if (h1Count === 1 && h2Count > 0) {
    // Single H1 acts as guide title/intro, H2 headers are primary chapters
    chapterLevel = 2;
    hasSoloTitleH1 = true;
  } else {
    chapterLevel = Math.min(...headers.map((h) => h.level));
  }

  const groups: ChapterGroup[] = [];
  let currentGroup: ChapterGroup | null = null;
  let currentSection: ChapterSection | null = null;

  for (const h of headers) {
    if (hasSoloTitleH1 && h.level === 1) {
      // Guide title entry at top (direct jump, 0 sections)
      groups.push({
        id: h.id,
        title: h.title,
        level: h.level,
        item: h,
        sections: [],
        totalItemsCount: 0,
      });
      currentGroup = null;
      currentSection = null;
    } else if (h.level <= chapterLevel) {
      // Top-level Chapter
      currentGroup = {
        id: h.id,
        title: h.title,
        level: h.level,
        item: h,
        sections: [],
        totalItemsCount: 0,
      };
      groups.push(currentGroup);
      currentSection = null;
    } else if (h.level === chapterLevel + 1) {
      // H2 category/section inside chapter
      if (!currentGroup) {
        currentGroup = {
          id: h.id,
          title: 'Введение',
          level: chapterLevel,
          item: h,
          sections: [],
          totalItemsCount: 0,
        };
        groups.push(currentGroup);
      }
      currentSection = {
        id: h.id,
        title: h.title,
        level: h.level,
        item: h,
        items: [],
      };
      currentGroup.sections.push(currentSection);
      currentGroup.totalItemsCount += 1;
    } else {
      // H3 location inside current H2 section
      if (!currentGroup) {
        currentGroup = {
          id: h.id,
          title: 'Введение',
          level: chapterLevel,
          item: h,
          sections: [],
          totalItemsCount: 0,
        };
        groups.push(currentGroup);
      }
      if (!currentSection) {
        currentSection = {
          id: h.id,
          title: h.title,
          level: h.level,
          item: h,
          items: [],
        };
        currentGroup.sections.push(currentSection);
      } else {
        currentSection.items.push(h);
      }
      currentGroup.totalItemsCount += 1;
    }
  }

  return { groups, chapterLevel };
}

export const TocPanel = () => {
  const headers = useUiStore((s) => s.headers);
  const activeSectionId = useUiStore((s) => s.activeSectionId);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const isDesktop = useIsDesktop();
  const listRef = useRef<HTMLDivElement>(null);

  // Group headers into hierarchical chapters and nested sections
  const { groups: chapterGroups, chapterLevel } = useMemo(
    () => buildChapterGroups(headers),
    [headers]
  );

  // Reliably determine the active chapter even if activeSectionId is an H4 in the guide text
  const activeChapterId = useMemo(() => {
    if (!activeSectionId || headers.length === 0) return null;
    const activeIdx = headers.findIndex((h) => h.id === activeSectionId);
    if (activeIdx === -1) return null;

    // Scan backwards from activeIdx to find the containing chapter
    for (let i = activeIdx; i >= 0; i--) {
      if (headers[i].level <= chapterLevel) {
        return headers[i].id;
      }
    }
    return chapterGroups[0]?.id || null;
  }, [headers, activeSectionId, chapterLevel, chapterGroups]);

  // Determine the effective active item for highlighting in the TOC (level <= 3)
  const activeTocItemId = useMemo(() => {
    if (!activeSectionId || headers.length === 0) return null;
    const activeIdx = headers.findIndex((h) => h.id === activeSectionId);
    if (activeIdx === -1) return null;

    // If current active is level <= 3, use it directly
    if (headers[activeIdx].level <= 3) {
      return headers[activeIdx].id;
    }
    // If current is H4, scan backwards to nearest H3/H2
    for (let i = activeIdx - 1; i >= 0; i--) {
      if (headers[i].level <= 3) {
        return headers[i].id;
      }
    }
    return activeSectionId;
  }, [headers, activeSectionId]);

  // --- refs для контракта сопровождения ---
  const mountedRef = useRef(false);
  const autoExpandedRef = useRef<string | null>(activeChapterId);
  const lastUserListScrollRef = useRef(0);
  const markUserListScroll = () => { lastUserListScrollRef.current = Date.now(); };

  // Инициализируем сразу с активной главой, чтобы в первом рендере подпункты уже были в DOM
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    return activeChapterId ? new Set([activeChapterId]) : new Set();
  });

  // Эффект A — при монтировании панели: выровнять и отцентрировать активный элемент/главу
  // ДО первой отрисовки кадра. Панель въезжает УЖЕ выровненной — скачков нет.
  useLayoutEffect(() => {
    mountedRef.current = true;

    // Раскрываем текущую главу, если не была раскрыта
    if (activeChapterId) {
      setExpandedIds((prev) => {
        if (prev.has(activeChapterId)) return prev;
        const n = new Set(prev);
        n.add(activeChapterId);
        return n;
      });
      autoExpandedRef.current = activeChapterId;
    }

    const container = listRef.current;
    if (!container) return;

    // 1. Если мы в самом начале документа (1-я глава и нет глубокого подпункта) —
    //    строго позиционируем скролл в 0, чтобы шапка первой главы не заезжала под sticky header
    const isAtBeginning =
      (!activeChapterId || activeChapterId === chapterGroups[0]?.id) &&
      (!activeTocItemId || activeTocItemId === chapterGroups[0]?.id);

    if (isAtBeginning) {
      container.scrollTop = 0;
      return;
    }

    // 2. Ищем целевой элемент: сначала конкретный активный подраздел/место, затем карточку главы
    let targetEl: HTMLElement | null = null;
    if (activeTocItemId) {
      targetEl = container.querySelector<HTMLElement>(`[data-item-id="${activeTocItemId}"]`);
    }
    if (!targetEl && activeChapterId) {
      targetEl = container.querySelector<HTMLElement>(`[data-chapter-id="${activeChapterId}"]`);
    }

    if (targetEl) {
      const containerRect = container.getBoundingClientRect();
      const elRect = targetEl.getBoundingClientRect();
      const stickyHeader = container.querySelector<HTMLElement>('.sticky');
      const stickyHeight = stickyHeader ? stickyHeader.offsetHeight : 44;

      // Центрируем активный блок в видимой рабочей области под липкой шапкой
      const visibleTop = containerRect.top + stickyHeight;
      const visibleHeight = container.clientHeight - stickyHeight;
      const targetCenter = visibleTop + visibleHeight / 2;
      const elCenter = elRect.top + elRect.height / 2;

      const desiredScroll = container.scrollTop + (elCenter - targetCenter);
      container.scrollTop = Math.max(0, desiredScroll);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Effect B — при смене активной главы / подраздела ВО ВРЕМЯ чтения: мягкое сопровождение без скачков
  useEffect(() => {
    if (!mountedRef.current || !activeChapterId) return;

    // 1) Раскрываем новую текущую главу.
    // Важно: НЕ схлопываем предыдущие главы во время непрерывного чтения,
    // чтобы не обрушивать высоту контента над скроллом и не вызывать скачки/дёргания.
    if (activeChapterId !== autoExpandedRef.current) {
      autoExpandedRef.current = activeChapterId;
      setExpandedIds((prev) => {
        if (prev.has(activeChapterId)) return prev;
        const n = new Set(prev);
        n.add(activeChapterId);
        return n;
      });
    }

    // 2) Мягкое центрирование: только если целевой элемент вышел за пределы комфортной видимости
    //    И пользователь не скроллил список оглавления последние 2 секунды
    const frameId = requestAnimationFrame(() => {
      const container = listRef.current;
      if (!container) return;

      let targetEl: HTMLElement | null = null;
      if (activeTocItemId) {
        targetEl = container.querySelector<HTMLElement>(`[data-item-id="${activeTocItemId}"]`);
      }
      if (!targetEl && activeChapterId) {
        targetEl = container.querySelector<HTMLElement>(`[data-chapter-id="${activeChapterId}"]`);
      }
      if (!targetEl) return;

      const stickyHeader = container.querySelector<HTMLElement>('.sticky');
      const stickyHeight = stickyHeader ? stickyHeader.offsetHeight : 44;
      const cRect = container.getBoundingClientRect();
      const eRect = targetEl.getBoundingClientRect();

      // Проверяем, вышел ли элемент за границы видимой области под липкой шапкой
      const fullyOutOfView =
        eRect.bottom < cRect.top + stickyHeight + 16 || eRect.top > cRect.bottom - 24;
      const userScrollingList = Date.now() - lastUserListScrollRef.current < 2000;

      if (fullyOutOfView && !userScrollingList) {
        const visibleTop = cRect.top + stickyHeight;
        const visibleHeight = container.clientHeight - stickyHeight;
        const targetCenter = visibleTop + visibleHeight / 2;
        const elCenter = eRect.top + eRect.height / 2;
        const target = Math.max(0, container.scrollTop + (elCenter - targetCenter));
        container.scrollTo({ top: target, behavior: 'smooth' });
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [activeChapterId, activeTocItemId]);

  const toggleChapter = (chapterId: string) => {
    vibrate(8);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) {
        next.delete(chapterId);
      } else {
        next.add(chapterId);
      }
      return next;
    });
  };

  const expandAll = () => {
    vibrate(8);
    setExpandedIds(
      new Set(chapterGroups.filter((g) => g.sections.length > 0).map((g) => g.id))
    );
  };

  const collapseAll = () => {
    vibrate(8);
    setExpandedIds(new Set());
  };

  const handleScrollTo = (id: string) => {
    vibrate(10);
    if (!isDesktop) {
      setActivePanel(null);
      setTimeout(() => {
        scrollToAndHighlight(id, 100);
      }, 250);
    } else {
      scrollToAndHighlight(id, 100);
    }
  };

  if (chapterGroups.length === 0) {
    return (
      <div className="text-center py-12 px-6 text-[var(--text-muted)] flex flex-col items-center justify-center my-auto">
        <List className="w-12 h-12 mb-3.5 opacity-20" />
        <p className="text-sm font-semibold text-[var(--text-color)]">Заголовки не найдены</p>
      </div>
    );
  }

  const chaptersWithContent = chapterGroups.filter((g) => g.sections.length > 0).length;

  return (
    <div
      ref={listRef}
      onWheel={markUserListScroll}
      onTouchMove={markUserListScroll}
      onPointerDown={markUserListScroll}
      className="px-3.5 sm:px-4 pt-0 pb-[calc(20px+env(safe-area-inset-bottom,0px))] m-0 h-full overflow-y-auto panel-content-scroll flex flex-col gap-2.5"
    >
      {/* Overview & Quick Toggle Actions (Sticky Header) */}
      {chaptersWithContent > 1 && (
        <div className="sticky top-0 z-10 -mx-3.5 sm:-mx-4 px-4.5 sm:px-5 py-2.5 mb-0.5 bg-[var(--bg-color)]/90 backdrop-blur-md border-b border-[var(--border-color)]/60 shrink-0 w-[calc(100%+1.75rem)] sm:w-[calc(100%+2rem)] flex items-center justify-between text-xs text-[var(--text-muted)] select-none">
          <span className="font-medium text-[12px]">
            {pluralizeRu(chapterGroups.length, 'глава', 'главы', 'глав')}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={expandAll}
              className="text-[12px] text-[var(--text-muted)] hover:text-[var(--accent-color)] transition-colors cursor-pointer bg-transparent border-none p-0 font-medium"
            >
              Развернуть все
            </button>
            <span className="opacity-40">·</span>
            <button
              type="button"
              onClick={collapseAll}
              className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors cursor-pointer bg-transparent border-none p-0 font-medium"
            >
              Свернуть все
            </button>
          </div>
        </div>
      )}

      {/* Chapters Accordion List */}
      {chapterGroups.map((group) => {
        const hasSections = group.sections.length > 0;
        const isExpanded = expandedIds.has(group.id);
        const isCurrentChapter = activeChapterId === group.id;

        return (
          <div
            key={group.id}
            data-chapter-id={group.id}
            className={`shrink-0 w-full rounded-xl border transition-all duration-200 overflow-hidden bg-[var(--surface-color)] ${
              isCurrentChapter
                ? 'border-[var(--accent-color)]/60 ring-1 ring-[var(--accent-color)]/25 shadow-xs'
                : 'border-[var(--border-color)] hover:border-[var(--border-hover)]'
            }`}
          >
            {/* Top Chapter Card / Trigger */}
            <button
              type="button"
              data-item-id={!hasSections ? group.id : undefined}
              aria-expanded={hasSections ? isExpanded : undefined}
              aria-controls={hasSections ? `toc-sections-${group.id}` : undefined}
              onClick={() => {
                if (hasSections) {
                  toggleChapter(group.id);
                } else {
                  handleScrollTo(group.id);
                }
              }}
              className="w-full text-left p-3.5 sm:p-4 flex items-center justify-between gap-3 select-none cursor-pointer bg-transparent border-none transition-colors hover:bg-[var(--bg-color)]/40 active:bg-[var(--bg-color)]/70"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {isCurrentChapter && (
                  <span
                    className="w-2 h-2 rounded-full bg-[var(--accent-color)] shrink-0"
                    title="Текущая глава"
                  />
                )}
                <span
                  className={`text-[15px] font-semibold leading-snug break-words ${
                    isCurrentChapter ? 'text-[var(--accent-color)]' : 'text-[var(--text-color)]'
                  }`}
                >
                  {group.title}
                </span>
              </div>

              {/* Right Indicator: Subsections Count + Chevron OR Direct Jump Arrow */}
              {hasSections ? (
                <div className="flex items-center gap-2 shrink-0 ml-1">
                  <span className="text-[11px] font-medium text-[var(--text-muted)] bg-[var(--bg-color)] px-2 py-0.5 rounded-full border border-[var(--border-color)] whitespace-nowrap">
                    {pluralizeRu(group.totalItemsCount, 'раздел', 'раздела', 'разделов')}
                  </span>
                  <div
                    className={`text-[var(--text-muted)] transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      isExpanded ? 'rotate-180 text-[var(--accent-color)]' : ''
                    }`}
                  >
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  </div>
                </div>
              ) : (
                <ArrowUpRight className="w-4 h-4 text-[var(--text-muted)] shrink-0 opacity-60 ml-1" />
              )}
            </button>

            {/* Smooth CSS Grid Accordion for Sections */}
            {hasSections && (
              <div
                className="grid transition-[grid-template-rows] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{ gridTemplateRows: isExpanded ? '1fr' : '0fr' }}
              >
                <div
                  className="min-h-0 overflow-hidden"
                  style={{
                    visibility: isExpanded ? 'visible' : 'hidden',
                    transition: `visibility 0s linear ${isExpanded ? '0s' : '250ms'}`,
                  }}
                >
                  <div
                    id={`toc-sections-${group.id}`}
                    role="region"
                    aria-label={group.title}
                    className={`px-3 sm:px-3.5 pb-3.5 pt-3 sm:pt-3.5 border-t border-[var(--border-color)]/60 bg-[var(--bg-color)]/30 transition-opacity duration-200 ${
                      isExpanded ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    {/* Action 1: Jump to Beginning of Chapter */}
                    <button
                      type="button"
                      data-item-id={group.id}
                      onClick={() => handleScrollTo(group.id)}
                      className={`w-full text-left flex items-center justify-between py-2 px-3 mb-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer border ${
                        activeTocItemId === group.id
                          ? 'text-[var(--accent-color)] bg-[var(--surface-color)] border-[var(--accent-color)] shadow-xs'
                          : 'text-[var(--accent-color)] bg-[var(--surface-color)]/70 hover:bg-[var(--surface-color)] border-[var(--border-color)]/70 hover:border-[var(--accent-color)]/40'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <ArrowUpToLine className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span className="truncate">В начало главы</span>
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    </button>

                    {/* Action 2+: Structured Sections (H2) and Places (H3) */}
                    <div className="space-y-2">
                      {group.sections.map((section) => {
                        const hasSubItems = section.items.length > 0;
                        const isSectionActive = activeTocItemId === section.id;

                        if (hasSubItems) {
                          return (
                            <div key={section.id} className="pt-1.5 pb-1">
                              {/* Section Title Link (H2 Category Header) */}
                              <button
                                type="button"
                                data-item-id={section.id}
                                onClick={() => handleScrollTo(section.id)}
                                className={`w-full text-left py-1.5 px-2.5 rounded-lg text-[13px] font-bold tracking-tight flex items-start gap-2 transition-colors cursor-pointer border-none bg-transparent ${
                                  isSectionActive
                                    ? 'text-[var(--accent-color)] bg-[var(--surface-color)]/90'
                                    : 'text-[var(--text-color)] hover:text-[var(--accent-color)] hover:bg-[var(--surface-color)]/50'
                                }`}
                              >
                                {isSectionActive && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0 mt-1.5" />
                                )}
                                <span className="leading-snug break-words flex-1">{section.title}</span>
                              </button>

                              {/* Nested H3 Locations Indented Tree */}
                              <div className="ml-3 pl-3 border-l-2 border-[var(--border-color)] mt-1 space-y-1">
                                {section.items.map((subItem) => {
                                  const isSubActive = activeTocItemId === subItem.id;
                                  return (
                                    <button
                                      key={subItem.id}
                                      type="button"
                                      data-item-id={subItem.id}
                                      onClick={() => handleScrollTo(subItem.id)}
                                      className={`w-full text-left py-1.5 px-2.5 rounded-md text-[12.5px] transition-all flex items-start gap-2 cursor-pointer border-none ${
                                        isSubActive
                                          ? 'bg-[var(--surface-color)] text-[var(--accent-color)] font-semibold shadow-xs ring-1 ring-[var(--accent-color)]/30'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--surface-color)]/70 font-normal'
                                      }`}
                                    >
                                      {isSubActive && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0 mt-1.5" />
                                      )}
                                      <span className="leading-snug break-words flex-1">{subItem.title}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        }

                        // Section without sub-items (e.g. "Кратко", "Роль в маршруте")
                        return (
                          <button
                            key={section.id}
                            type="button"
                            data-item-id={section.id}
                            onClick={() => handleScrollTo(section.id)}
                            className={`w-full text-left py-1.5 px-2.5 rounded-lg text-[13px] transition-all flex items-start gap-2 cursor-pointer border-none ${
                              isSectionActive
                                ? 'bg-[var(--surface-color)] text-[var(--accent-color)] font-semibold shadow-xs ring-1 ring-[var(--accent-color)]/30'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--surface-color)]/80 font-medium'
                            }`}
                          >
                            {isSectionActive && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0 mt-1.5" />
                            )}
                            <span className="leading-snug break-words flex-1">{section.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};



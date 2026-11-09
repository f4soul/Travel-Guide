import { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import parse, { domToReact, Element } from 'html-react-parser';
import React from 'react';
import {
  Maximize2,
  Pencil,
  MoreHorizontal,
  Bookmark,
  MessageSquarePlus,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { ImageLightbox } from '../common/ImageLightbox';
import { GuideEditorModal } from '../modals/GuideEditorModal';
import { useUiStore, HeaderItem } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useAppStore } from '../../store/useAppStore';
import { getEffectiveScrollMetrics } from '../../hooks/useScrollLock';
import { copyToClipboard, showToast } from '../../lib/toast';
import { popoverTop, headerBadgeToast } from '../../lib/motionPresets';

interface MarkdownReaderProps {
  content: string;
}

import { vibrate } from '../../lib/haptics';
import { TripHero } from './TripHero';
import {
  type TripInfo,
  extractTripInfo,
  isRouteHeaderLine,
  isStandaloneTripDateLine,
} from '../../lib/tripInfo';
import { resolveNoteSection, resolveBookmarkSection, normalizeTitle } from '../../lib/sectionMatcher';

interface SectionActivity {
  bookmarkedIds: Set<string>;
  noteCountsById: Map<string, number>;
}

const SectionActivityContext = React.createContext<SectionActivity>({
  bookmarkedIds: new Set(),
  noteCountsById: new Map(),
});

let activeLightboxListener: ((img: { src: string; alt: string }) => void) | null = null;
const openGuideLightbox = (img: { src: string; alt: string }) => {
  activeLightboxListener?.(img);
};

const HeaderActions = ({ 
  id, 
  legacyId, 
  flatId, 
  title, 
  parentTitle,
  level = 2,
  canEditGuide = false,
}: { 
  id: string; 
  legacyId: string; 
  flatId?: string; 
  title: string; 
  parentTitle?: string;
  level?: number;
  canEditGuide?: boolean;
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuUp, setMenuUp] = useState(false);
  const menuWrapperRef = useRef<HTMLDivElement>(null);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);

  const { bookmarkedIds, noteCountsById } = React.useContext(SectionActivityContext);
  const isBookmarked = bookmarkedIds.has(id);
  const count = noteCountsById.get(id) || 0;

  const toggleBookmark = useDataStore((s) => s.toggleBookmark);
  const openNoteThread = useUiStore((s) => s.openNoteThread);
  const openGuideEditor = useUiStore((s) => s.openGuideEditor);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuWrapperRef.current && !menuWrapperRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [isMenuOpen]);

  const isMinorHeader = level >= 4;
  const hasAnyActive = isBookmarked || count > 0;

  const handleToggleMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    vibrate(10);
    if (!isMenuOpen) {
      const rect = triggerBtnRef.current?.getBoundingClientRect();
      if (rect) {
        const spaceBottom = window.innerHeight - rect.bottom;
        setMenuUp(spaceBottom < 220 && rect.top > 220);
      }
    }
    setIsMenuOpen((prev) => !prev);
  };

  return (
    <div
      ref={menuWrapperRef}
      className={`header-actions ${isMenuOpen ? 'menu-open !z-40' : ''} ${
        isMinorHeader && !hasAnyActive && !isMenuOpen
          ? 'hidden md:flex md:opacity-0 md:group-hover:opacity-100 transition-opacity'
          : ''
      }`}
      data-panel-trigger="true"
    >
      {/* Индикаторы активной закладки и заметок с фирменной пружинной анимацией тостов (headerBadgeToast) */}
      <AnimatePresence initial={false}>
        {isBookmarked && (
          <motion.button
            key="active-bookmark-badge"
            {...headerBadgeToast}
            type="button"
            className="action-btn btn-bookmark active-bookmark"
            aria-label="Убрать из закладок"
            title="В закладках (нажмите, чтобы убрать)"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              vibrate(15);
              toggleBookmark(id, title);
              showToast('Удалено из закладок');
            }}
          >
            <svg className="w-[17px] h-[17px]" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
          </motion.button>
        )}

        {count > 0 && (
          <motion.button
            key="active-note-badge"
            {...headerBadgeToast}
            type="button"
            className="action-btn btn-note active-note"
            aria-label="Открыть заметки раздела"
            title={`Заметки раздела (${count})`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openNoteThread({ id, legacyId, flatId, title, parentTitle });
            }}
          >
            <svg className="w-[17px] h-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
            <span className="note-count-badge">{count > 9 ? '9+' : count.toString()}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Кнопка меню действий раздела (•••) — только для планшетов и ПК (>= 768px) */}
      <button
        ref={triggerBtnRef}
        type="button"
        onClick={handleToggleMenu}
        aria-label="Действия с разделом"
        aria-expanded={isMenuOpen}
        title="Действия с разделом"
        className={`action-btn !hidden md:!flex ${
          isMenuOpen ? '!opacity-100 !bg-[var(--highlight-bg)] !text-[var(--accent-color)]' : ''
        }`}
      >
        <MoreHorizontal className="w-[17px] h-[17px]" />
      </button>

      {/* Выпадающее меню действий раздела (Планшеты и ПК >= 768px) */}
      <div
        className={`hidden md:block absolute right-0 z-50 pointer-events-none ${
          menuUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
        }`}
      >
        <AnimatePresence>
          {isMenuOpen && (
            <motion.div
              {...popoverTop}
              style={{ fontSize: '13px', lineHeight: '1.4', fontWeight: 500 }}
              className="pointer-events-auto isolate transform-gpu will-change-[transform,opacity] w-52 p-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-xl flex flex-col gap-0.5 text-[var(--text-color)] font-sans normal-case tracking-normal"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsMenuOpen(false);
                  openNoteThread({ id, legacyId, flatId, title, parentTitle });
                }}
                className="w-full text-left px-3 py-2 text-xs sm:text-[13px] rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <MessageSquarePlus className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span className="truncate">Заметки</span>
                </span>
                {count > 0 && (
                  <span className="nomadic-count-badge bg-[var(--accent-color)] text-white text-[10px]"><span>{count}</span></span>
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  vibrate(15);
                  setIsMenuOpen(false);
                  toggleBookmark(id, title);
                  showToast(isBookmarked ? 'Удалено из закладок' : 'Добавлено в закладки');
                }}
                className="w-full text-left px-3 py-2 text-xs sm:text-[13px] rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
              >
                <Bookmark
                  className={`w-4 h-4 shrink-0 ${
                    isBookmarked
                      ? 'fill-[var(--accent-gold)] text-[var(--accent-gold)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                />
                <span className="truncate">
                  {isBookmarked ? 'Убрать закладку' : 'В закладки'}
                </span>
              </button>

              {canEditGuide && level <= 3 && (
                <>
                  <div className="my-0.5 h-px bg-[var(--border-color)]/60" />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      vibrate(12);
                      setIsMenuOpen(false);
                      openGuideEditor({ title, level });
                    }}
                    className="w-full text-left px-3 py-2 text-xs sm:text-[13px] rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                  >
                    <Pencil className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">Изменить раздел</span>
                  </button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

const stripAnchorFromChildren = (children: any[]) => {
  if (!children || !Array.isArray(children)) return children;
  return children.map((child, index) => {
    if (index === children.length - 1 && child.type === 'text' && typeof child.data === 'string') {
      return {
        ...child,
        data: child.data.replace(/\{#([a-zA-Z0-9_-]+)\}\s*$/, '').trimEnd()
      };
    }
    return child;
  });
};

const extractTextFromNode = (node: any): string => {
  if (node.type === 'text') return node.data || '';
  if (node.children) {
    return node.children.map(extractTextFromNode).join('');
  }
  return '';
};

const ScrollableTable = ({ children }: { children: React.ReactNode }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const updateScrollState = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setIsOverflowing(maxScroll > 4);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollState();
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    return () => ro.disconnect();
  }, []);

  const scrollByStep = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    vibrate(8);
    el.scrollBy({
      left: dir * Math.max(160, Math.round(el.clientWidth * 0.65)),
      behavior: 'smooth',
    });
  };

  return (
    <div className="my-5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] overflow-hidden shadow-2xs">
      {isOverflowing && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[var(--highlight-bg)]/55 border-b border-[var(--border-color)]/80 text-[11px] font-medium text-[var(--text-muted)] select-none">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
            <span className="truncate">Листайте таблицу вбок</span>
          </span>
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canScrollLeft}
              onClick={() => scrollByStep(-1)}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] disabled:opacity-35 hover:border-[var(--accent-color)]/50 active:scale-95 transition-all cursor-pointer disabled:cursor-default p-0"
              aria-label="Прокрутить таблицу влево"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canScrollRight}
              onClick={() => scrollByStep(1)}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] disabled:opacity-35 hover:border-[var(--accent-color)]/50 active:scale-95 transition-all cursor-pointer disabled:cursor-default p-0"
              aria-label="Прокрутить таблицу вправо"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={updateScrollState}
          className="table-scroll-container"
        >
          <table>{children}</table>
        </div>

        {/* Плавные боковые тени-индикаторы продолжения колонок */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[var(--surface-color)] to-transparent transition-opacity duration-200 ${
            canScrollLeft ? 'opacity-95' : 'opacity-0'
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--surface-color)] via-[var(--surface-color)]/70 to-transparent transition-opacity duration-200 ${
            canScrollRight ? 'opacity-95' : 'opacity-0'
          }`}
        />
      </div>
    </div>
  );
};

interface ParsedGuideResult {
  reactContent: ReturnType<typeof parse>;
  extractedHeaders: HeaderItem[];
  estimatedTime: number;
  tripInfo: TripInfo;
  firstH1Title: string | null;
}

const parsedGuideCache = new Map<string, ParsedGuideResult>();

function parseGuideMarkdown(content: string, canEditGuide: boolean): ParsedGuideResult {
  const cacheKey = `${canEditGuide ? '1' : '0'}:${content}`;
  const cached = parsedGuideCache.get(cacheKey);
  if (cached) return cached;

  marked.setOptions({ breaks: true });
  const rawHtml = marked.parse(content) as string;

  // Calculate reading time (~220 words per minute)
  const textOnly = content
    .replace(/<[^>]*>?/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*`_~>-]/g, '')
    .trim();
  const wordCount = textOnly.split(/\s+/).filter((w) => w.length > 0).length;
  const estimatedTime = Math.max(1, Math.ceil(wordCount / 220));

  const tripInfo = extractTripInfo(content);

  const safeHtml = DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['target', 'id', 'data-id', 'data-flat-id', 'data-legacy-id', 'data-title', 'data-explicit-id'],
  });

  let headerIndex = 0;
  const headers: HeaderItem[] = [];
  const slugCounts: Record<string, number> = {};
  const ancestorStack: Array<{ level: number; title: string; id: string; baseSlug: string }> = [];

  let hasSeenPrimaryH1 = false;
  let hasPassedIntroHeaderZone = false;
  let hasSeenContentSection = false;
  let capturedFirstH1Title: string | null = null;

  // Определяем, есть ли в самой шапке документа (до цитаты >, разделителя --- или таблиц |)
  // подзаголовок-слоган уровня H2/H3 перед технической строкой маршрута/дат
  // (например: "## История, киберпанк и золотая осень Сычуани" в путеводителе по Китаю)
  const topLines = content.split('\n').slice(0, 20);
  let lastIntroMetaLineIdx = -1;
  for (let i = 0; i < topLines.length; i++) {
    const trimmed = topLines[i].trim();
    if (!trimmed || trimmed.startsWith('# ')) continue;
    // Как только встретили цитату (>), горизонтальный разделитель (---) или таблицу (|),
    // шапка документа закончилась — дальше идут настоящие разделы (например, «Паспорт путешествия»)
    if (
      trimmed.startsWith('>') ||
      trimmed.startsWith('|') ||
      /^(?:---+|___+|\*\*\*+)\s*$/.test(trimmed)
    ) {
      break;
    }
    if (isRouteHeaderLine(trimmed) || isStandaloneTripDateLine(trimmed)) {
      lastIntroMetaLineIdx = i;
    }
  }
  const introTaglineTitles = new Set<string>();
  if (lastIntroMetaLineIdx > 0) {
    for (let i = 0; i < lastIntroMetaLineIdx; i++) {
      const m = topLines[i].trim().match(/^#{2,4}\s+(.+)$/);
      if (m && !isRouteHeaderLine(m[1])) {
        introTaglineTitles.add(normalizeTitle(m[1])) ;
      }
    }
  }

  const options: any = {
    replace: (domNode: any) => {
      if (domNode instanceof Element && domNode.name === 'blockquote') {
        hasPassedIntroHeaderZone = true;
      }

      if (domNode instanceof Element && (domNode.name === 'ul' || domNode.name === 'ol')) {
        hasPassedIntroHeaderZone = true;
        hasSeenContentSection = true;
      }

      // Оборачиваем таблицы в интерактивный скролл-контейнер с индикатором прокрутки
      if (domNode instanceof Element && domNode.name === 'table') {
        hasPassedIntroHeaderZone = true;
        hasSeenContentSection = true;
        return (
          <ScrollableTable>
            {domToReact(domNode.children as any, options)}
          </ScrollableTable>
        );
      }

      // Intercept Headers
      if (domNode instanceof Element && ['h1', 'h2', 'h3', 'h4'].includes(domNode.name)) {
        const level = parseInt(domNode.name[1], 10);
        const rawText = extractTextFromNode(domNode);

        // 1. Explicit Anchor {#my-id}
        const explicitMatch = rawText.match(/\{#([a-zA-Z0-9_-]+)\}\s*$/);
        const explicitId = explicitMatch ? explicitMatch[1] : null;
        const cleanTitle = explicitMatch
          ? rawText.replace(/\{#([a-zA-Z0-9_-]+)\}\s*$/, '').trim()
          : rawText.trim();

        // Первый H1 уже отображается как главный заголовок внутри TripHero;
        // скрываем дублирующий заголовок в теле статьи
        if (level === 1 && !hasSeenPrimaryH1) {
          hasSeenPrimaryH1 = true;
          capturedFirstH1Title = cleanTitle;
          return <React.Fragment />;
        }

        // В самой шапке документа (строго до первой цитаты >, разделителя --- или таблицы)
        // скрываем дублирующую техническую строку маршрута (со стрелками →) и рендерим вводный слоган без •••
        if (!hasPassedIntroHeaderZone) {
          if (tripInfo.route && tripInfo.route.length >= 2 && isRouteHeaderLine(cleanTitle)) {
            return <React.Fragment />;
          }
          if (introTaglineTitles.has(normalizeTitle(cleanTitle))) {
            const cleanedChildren = explicitMatch
              ? stripAnchorFromChildren(domNode.children as any[])
              : domNode.children;
            return (
              <p className="intro-tagline">
                {domToReact(cleanedChildren as any, options)}
              </p>
            );
          }
        }

        hasPassedIntroHeaderZone = true;
        hasSeenContentSection = true;

        // 2. Base slug with Unicode alphanumeric characters (supports Russian, English, Chinese, etc.)
        let baseSlug = cleanTitle
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, '-')
          .replace(/^-+|-+$/g, '');

        if (!baseSlug) baseSlug = `section-${headerIndex}`;

        // 3. Maintain ancestor stack for breadcrumbs & hierarchy
        while (ancestorStack.length > 0 && ancestorStack[ancestorStack.length - 1].level >= level) {
          ancestorStack.pop();
        }
        const parent = ancestorStack.length > 0 ? ancestorStack[ancestorStack.length - 1] : null;
        const parentTitle = parent ? parent.title : undefined;
        const parentId = parent ? parent.id : undefined;
        const breadcrumb = ancestorStack.map((a) => a.title).join(' › ');

        // 4. Hierarchical slug
        let hierarchicalSlug = baseSlug;
        if (parent && parent.baseSlug) {
          hierarchicalSlug = `${parent.baseSlug}--${baseSlug}`;
        }

        let id = explicitId || hierarchicalSlug;
        if (!explicitId) {
          if (slugCounts[hierarchicalSlug]) {
            id = `${hierarchicalSlug}-${slugCounts[hierarchicalSlug]}`;
            slugCounts[hierarchicalSlug]++;
          } else {
            slugCounts[hierarchicalSlug] = 1;
          }
        }

        const legacyId = `section-${headerIndex}`;
        headers.push({
          id,
          title: cleanTitle,
          level,
          flatId: baseSlug,
          legacyId,
          parentTitle,
          parentId,
          breadcrumb,
          isExplicitId: Boolean(explicitId),
        });
        ancestorStack.push({ level, title: cleanTitle, id, baseSlug });
        headerIndex++;

        const Tag = domNode.name as any;
        const cleanedChildren = explicitMatch
          ? stripAnchorFromChildren(domNode.children as any[])
          : domNode.children;

        return (
          <Tag
            id={id}
            data-flat-id={baseSlug}
            data-legacy-id={legacyId}
            data-title={cleanTitle}
            data-explicit-id={explicitId ? 'true' : undefined}
            className="relative group has-[.header-actions.menu-open]:z-40"
          >
            {domToReact(cleanedChildren as any, options)}
            <span className="heading-tap-affordance inline-block md:hidden ml-1.5 opacity-35 text-[0.7em] text-[var(--accent-color)] select-none pointer-events-none" aria-hidden="true">▾</span>
            <HeaderActions
              id={id}
              legacyId={legacyId}
              flatId={baseSlug}
              title={cleanTitle}
              parentTitle={parentTitle}
              level={level}
              canEditGuide={canEditGuide}
            />
          </Tag>
        );
      }

      // Скрываем технический разделитель <hr> во вступлении до первого содержательного раздела
      if (domNode instanceof Element && domNode.name === 'hr') {
        hasPassedIntroHeaderZone = true;
        if (!hasSeenContentSection) {
          return <React.Fragment />;
        }
      }

      // Intercept paragraphs: skip duplicate standalone intro dates and handle <p><img></p>
      if (domNode instanceof Element && domNode.name === 'p') {
        if (!hasPassedIntroHeaderZone && tripInfo.dateFrom && tripInfo.dateTo) {
          const rawPText = extractTextFromNode(domNode).trim();
          if (isStandaloneTripDateLine(rawPText)) {
            return <React.Fragment />;
          }
        }

        const nonWhitespaceChildren = domNode.children.filter((child: any) => {
          if (child.type === 'text' && !child.data.trim()) return false;
          return true;
        });
        if (nonWhitespaceChildren.length === 1 && nonWhitespaceChildren[0] instanceof Element && nonWhitespaceChildren[0].name === 'img') {
          const imgNode = nonWhitespaceChildren[0] as Element;
          const src = imgNode.attribs.src || '';
          const alt = imgNode.attribs.alt || '';
          return (
            <figure className="my-5 sm:my-6 block group/figure select-none">
              <div
                className="relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] shadow-xs hover:shadow-md transition-all cursor-zoom-in max-w-[340px] sm:max-w-md mx-auto aspect-16/10 flex items-center justify-center group/card"
                onClick={() => {
                  vibrate(12);
                  openGuideLightbox({ src, alt: alt || 'Изображение' });
                }}
              >
                <img
                  {...imgNode.attribs}
                  loading="lazy"
                  draggable={false}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{
                    WebkitTouchCallout: 'none',
                    userSelect: 'none',
                    touchAction: 'manipulation',
                  } as React.CSSProperties}
                  className="w-full h-full object-cover object-center group-hover/card:scale-105 transition-transform duration-300"
                />

                {/* Subtle Gradient Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-80 group-hover/card:opacity-90 transition-opacity pointer-events-none" />

                {/* Floating Bottom Info Bar */}
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white pointer-events-none gap-2">
                  <span className="text-xs font-medium tracking-wide drop-shadow-sm truncate">
                    {alt || 'Нажмите для увеличения'}
                  </span>
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-black/60 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white shadow-xs shrink-0 group-hover/card:bg-[var(--accent-color)] group-hover/card:border-transparent transition-colors">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
              {alt && (
                <figcaption className="text-xs text-center text-[var(--text-muted)] mt-2 font-medium px-2">
                  {alt}
                </figcaption>
              )}
            </figure>
          );
        }
      }

      // Intercept Images for Editorial Magazine Card / Thumbnail
      if (domNode instanceof Element && domNode.name === 'img') {
        const src = domNode.attribs.src || '';
        const alt = domNode.attribs.alt || '';
        return (
          <figure className="my-5 sm:my-6 block group/figure select-none">
            <div
              className="relative overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] shadow-xs hover:shadow-md transition-all cursor-zoom-in max-w-[340px] sm:max-w-md mx-auto aspect-16/10 flex items-center justify-center group/card"
              onClick={() => {
                vibrate(12);
                openGuideLightbox({ src, alt: alt || 'Изображение' });
              }}
            >
              <img
                {...domNode.attribs}
                loading="lazy"
                draggable={false}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  WebkitTouchCallout: 'none',
                  userSelect: 'none',
                  touchAction: 'manipulation',
                } as React.CSSProperties}
                className="w-full h-full object-cover object-center group-hover/card:scale-105 transition-transform duration-300"
              />

              {/* Subtle Gradient Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-80 group-hover/card:opacity-90 transition-opacity pointer-events-none" />

              {/* Floating Bottom Info Bar */}
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white pointer-events-none gap-2">
                <span className="text-xs font-medium tracking-wide drop-shadow-sm truncate">
                  {alt || 'Нажмите для увеличения'}
                </span>
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-black/60 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white shadow-xs shrink-0 group-hover/card:bg-[var(--accent-color)] group-hover/card:border-transparent transition-colors">
                  <Maximize2 className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
            {alt && (
              <figcaption className="text-xs text-center text-[var(--text-muted)] mt-2 font-medium px-2">
                {alt}
              </figcaption>
            )}
          </figure>
        );
      }

      // Intercept inline <code> tags for one-tap copy
      if (domNode instanceof Element && domNode.name === 'code') {
        const parentTag = domNode.parent instanceof Element ? domNode.parent.name.toLowerCase() : '';
        if (parentTag !== 'pre') {
          const rawCode = extractTextFromNode(domNode);
          return (
            <code
              {...domNode.attribs}
              className={`${domNode.attribs.class || ''} inline-code-copy cursor-pointer`}
              title="Нажмите, чтобы скопировать"
              onClick={(e) => {
                e.stopPropagation();
                vibrate(15);
                copyToClipboard(rawCode, `Скопировано: ${rawCode}`);
              }}
            >
              {domToReact(domNode.children as any, options)}
            </code>
          );
        }
      }

      // Intercept <a> links: open image links in lightbox, external links in new tab
      if (domNode instanceof Element && domNode.name === 'a') {
        const href = domNode.attribs.href || '';
        const isImageLink = /\.(jpg|jpeg|png|webp|gif|svg)(\?.*)?$/i.test(href);

        if (isImageLink) {
          return (
            <a
              {...domNode.attribs}
              href={href}
              className={`${domNode.attribs.class || ''} font-medium text-[var(--accent-color)] hover:underline inline-flex items-center gap-1 cursor-pointer`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                vibrate(12);
                const title = extractTextFromNode(domNode) || 'Изображение';
                openGuideLightbox({ src: href, alt: title });
              }}
            >
              {domToReact(domNode.children as any, options)}
            </a>
          );
        }

        const isExternal = href.startsWith('http://') || href.startsWith('https://');
        return (
          <a
            {...domNode.attribs}
            href={href}
            target={isExternal ? '_blank' : domNode.attribs.target}
            rel={isExternal ? 'noopener noreferrer' : domNode.attribs.rel}
            className={`${domNode.attribs.class || ''} font-medium text-[var(--accent-color)] hover:underline`}
          >
            {domToReact(domNode.children as any, options)}
          </a>
        );
      }

      // Intercept Text for Chinese Characters (cn-copy)
      if (domNode.type === 'text' && domNode.data) {
        // Ignore parent elements that shouldn't be processed for cn-copy
        if (domNode.parent && domNode.parent instanceof Element) {
          const parentTag = domNode.parent.name.toLowerCase();
          if (['a', 'button', 'script', 'style', 'pre'].includes(parentTag)) {
            return domNode.data;
          }
        }

        const cnRegex = /([\u4E00-\u9FFF]+)/;
        if (cnRegex.test(domNode.data)) {
          const parts = domNode.data.split(cnRegex);
          return (
            <>
              {parts.map((part: string, i: number) => {
                if (/^[\u4E00-\u9FFF]+$/.test(part)) {
                  return (
                    <span
                      key={i}
                      className="cn-copy cursor-pointer relative"
                      title="Нажмите, чтобы скопировать"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyToClipboard(part, `Скопировано: ${part}`);
                      }}
                    >
                      {part}
                    </span>
                  );
                }
                return part;
              })}
            </>
          );
        }
      }
    },
  };

  const parsed = parse(safeHtml, options);
  const firstH1 = headers.find((h) => h.level === 1);
  const firstH1Title = capturedFirstH1Title || (firstH1 ? firstH1.title : null);
  const result: ParsedGuideResult = {
    reactContent: parsed,
    extractedHeaders: headers,
    estimatedTime,
    tripInfo,
    firstH1Title,
  };

  if (parsedGuideCache.size > 15) {
    const oldestKey = parsedGuideCache.keys().next().value;
    if (oldestKey) parsedGuideCache.delete(oldestKey);
  }
  parsedGuideCache.set(cacheKey, result);
  return result;
}

/**
 * Фоновый прогрев распарсенного дерева путеводителя (marked + DOMPurify + html-react-parser)
 * для мгновенного открытия даже самых объёмных гайдов (например, «Китай» 92 КБ) в 0 мс.
 */
export function preparseGuideContent(content: string, canEditGuide = true): void {
  if (!content) return;
  try {
    parseGuideMarkdown(content, canEditGuide);
  } catch {
    // ignore background pre-parse errors
  }
}

export const MarkdownReader = React.memo(({ content }: MarkdownReaderProps) => {
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  // СКРОЛЛ-ЛОК лайтбокса живёт в самом ImageLightbox (useScrollLock(isOpen)).
  // Раньше дублировался здесь — на один диалог приходилось два лока (count 2→0):
  // баланс восстанавливался, но рассинхрон при гонках размонтирования протекал блокировку body.

  useEffect(() => {
    activeLightboxListener = setLightboxImage;
    return () => {
      if (activeLightboxListener === setLightboxImage) {
        activeLightboxListener = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!lightboxImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [lightboxImage]);

  const containerRef = useRef<HTMLDivElement>(null);
  const setHeaders = useUiStore((s) => s.setHeaders);
  const setActiveSectionId = useUiStore((s) => s.setActiveSectionId);
  const isGuideEditorOpen = useUiStore((s) => s.isGuideEditorOpen);
  const editingGuideSection = useUiStore((s) => s.editingGuideSection);
  const closeGuideEditor = useUiStore((s) => s.closeGuideEditor);
  const setFloatingSection = useUiStore((s) => s.setFloatingSection);

  const tripCode = useAppStore((s) => s.tripCode);
  const canEditGuide = Boolean(tripCode);

  const {
    reactContent,
    extractedHeaders,
    estimatedTime,
    tripInfo,
    firstH1Title,
  } = useMemo(() => parseGuideMarkdown(content, canEditGuide), [content, canEditGuide]);

  const bookmarks = useDataStore((s) => s.bookmarks);
  const notes = useDataStore((s) => s.notes);

  // Вычисляем принадлежность закладок и заметок к разделам ОДИН раз на документ (O(B + N) с O(1) индексом),
  // вместо повторного прогона resolveNoteSection внутри каждого из 190 компонентов HeaderActions
  const sectionActivity = useMemo<SectionActivity>(() => {
    const bookmarkedIds = new Set<string>();
    const noteCountsById = new Map<string, number>();

    if (extractedHeaders.length === 0) {
      return { bookmarkedIds, noteCountsById };
    }

    for (let i = 0; i < bookmarks.length; i++) {
      const b = bookmarks[i];
      const res = resolveBookmarkSection(b, extractedHeaders);
      if (!res.isOrphan && res.resolvedId) {
        bookmarkedIds.add(res.resolvedId);
      } else if (b.sectionId) {
        bookmarkedIds.add(b.sectionId);
      }
    }

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const res = resolveNoteSection(n, extractedHeaders);
      const targetId = !res.isOrphan && res.resolvedId ? res.resolvedId : n.sectionId;
      if (targetId) {
        noteCountsById.set(targetId, (noteCountsById.get(targetId) || 0) + 1);
      }
    }

    return { bookmarkedIds, noteCountsById };
  }, [extractedHeaders, bookmarks, notes]);

  const sectionActivityRef = useRef(sectionActivity);
  useEffect(() => {
    sectionActivityRef.current = sectionActivity;
  }, [sectionActivity]);

  useEffect(() => {
    setHeaders(extractedHeaders);
  }, [extractedHeaders, setHeaders]);

  // Контроллер открытия нижней шторки (SectionActionSheet, Вариант Б) по тапу на заголовок на мобильных (< 768px)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let touchStartY = 0;
    let touchStartX = 0;
    let didMove = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 768 || e.touches.length !== 1) return;
      touchStartY = e.touches[0].clientY;
      touchStartX = e.touches[0].clientX;
      didMove = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const dy = Math.abs(e.touches[0].clientY - touchStartY);
      const dx = Math.abs(e.touches[0].clientX - touchStartX);
      if (dy > 8 || dx > 8) {
        didMove = true;
      }
    };

    const handleClick = (e: MouseEvent) => {
      if (window.innerWidth >= 768) return;
      if (didMove) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (target.closest('.header-actions, a, button, .cn-copy, figure, table')) {
        return;
      }

      const headingEl = target.closest('h1[id], h2[id], h3[id], h4[id]') as HTMLElement | null;
      if (headingEl && container.contains(headingEl)) {
        vibrate(10);
        const id = headingEl.id;
        const rawTitle = headingEl.getAttribute('data-title') || headingEl.textContent?.replace('▾', '').trim() || '';
        const level = parseInt(headingEl.tagName.slice(1), 10) || 2;
        const legacyId = headingEl.getAttribute('data-legacy-id') || undefined;
        const flatId = headingEl.getAttribute('data-flat-id') || undefined;

        setFloatingSection({
          id,
          title: rawTitle,
          level,
          legacyId,
          flatId,
        });
      }
    };

    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('click', handleClick);

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('click', handleClick);
    };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const headers = Array.from(container.querySelectorAll('h1, h2, h3, h4')) as HTMLElement[];
    if (headers.length === 0) return;

    // Cache absolute document offsets so scroll frames never trigger layout reflow via getBoundingClientRect()
    let cachedOffsets: { id: string; top: number }[] = [];
    const measureHeaderOffsets = () => {
      const { scrollTop: scrollY } = getEffectiveScrollMetrics();
      cachedOffsets = headers.map((el) => ({
        id: el.id,
        top: el.getBoundingClientRect().top + scrollY,
      }));
    };

    measureHeaderOffsets();

    let rafId: number | null = null;
    const evaluateActiveSection = () => {
      rafId = null;
      if (cachedOffsets.length === 0) return;
      const { scrollTop } = getEffectiveScrollMetrics();
      const threshold = scrollTop + 120; // sticky header + padding
      let currentActiveId = cachedOffsets[0].id;

      // Binary search over sorted cachedOffsets (O(log N) instead of 190 DOM reflows)
      let low = 0;
      let high = cachedOffsets.length - 1;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (cachedOffsets[mid].top <= threshold) {
          currentActiveId = cachedOffsets[mid].id;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      if (useUiStore.getState().activeSectionId !== currentActiveId) {
        setActiveSectionId(currentActiveId);
      }
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(evaluateActiveSection);
    };

    const handleResize = () => {
      measureHeaderOffsets();
      handleScroll();
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(container);
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('nomadic:scroll-unlocked', handleResize);
    evaluateActiveSection();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('nomadic:scroll-unlocked', handleResize);
      if (ro) ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [reactContent, setActiveSectionId]);

  return (
    <div className="relative">
      <TripHero
        tripInfo={tripInfo}
        estimatedTime={estimatedTime}
        firstH1Title={firstH1Title}
      />
      <SectionActivityContext.Provider value={sectionActivity}>
        <div ref={containerRef} className="markdown-body">
          {reactContent}
        </div>
      </SectionActivityContext.Provider>

      <AnimatePresence>
        {lightboxImage && (
          <ImageLightbox
            src={lightboxImage.src}
            alt={lightboxImage.alt}
            onClose={() => setLightboxImage(null)}
          />
        )}
      </AnimatePresence>

      {tripCode && (
        <GuideEditorModal
          isOpen={isGuideEditorOpen}
          tripCode={tripCode}
          initialContent={content}
          initialSection={editingGuideSection}
          onClose={closeGuideEditor}
        />
      )}
    </div>
  );
});

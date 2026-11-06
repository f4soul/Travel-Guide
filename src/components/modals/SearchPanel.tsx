import { useState, useMemo, useEffect } from 'react';
import { useUiStore } from '../../store/useUiStore';
import { useAppStore } from '../../store/useAppStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { Search } from 'lucide-react';
import DOMPurify from 'dompurify';
import { scrollToAndHighlight } from '../../lib/scroll';
import { PanelEmptyState } from '../ui/PanelEmptyState';

interface IndexedBlock {
  id: string;
  rawText: string;
  lowerText: string;
  element: HTMLElement;
  headingContext?: string;
}

export const SearchPanel = () => {
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const query = useUiStore((s) => s.searchQuery);
  const guideRefreshTrigger = useAppStore((s) => s.guideRefreshTrigger);
  const isDesktop = useIsDesktop();
  const [debouncedQuery, setDebouncedQuery] = useState(query);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query);
    }, 180);
    return () => clearTimeout(handler);
  }, [query]);

  // Pre-build index of text blocks and heading hierarchy once per guide
  const indexedBlocks = useMemo<IndexedBlock[]>(() => {
    const container = document.querySelector('.markdown-body');
    if (!container) return [];

    const elements = Array.from(
      container.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, tr')
    ) as HTMLElement[];

    const blocks: IndexedBlock[] = [];
    const seenTexts = new Set<string>();

    elements.forEach((el, index) => {
      // Clone element to remove header actions from text search
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelector('.header-actions')?.remove();
      const rawText = clone.textContent?.trim() || '';

      if (!rawText || rawText.length < 2) return;

      const textKey = rawText.substring(0, 80);
      if (seenTexts.has(textKey)) return;
      seenTexts.add(textKey);

      // Find header path for context
      const headerPath: string[] = [];
      let currentLevel = 5;
      let current: Element | null = el;

      while (current) {
        let prev: Element | null = current.previousElementSibling;
        while (prev && currentLevel > 1) {
          const tagName = prev.tagName;
          if (['H1', 'H2', 'H3', 'H4'].includes(tagName)) {
            const level = parseInt(tagName[1], 10);
            if (level < currentLevel) {
              currentLevel = level;
              const hClone = prev.cloneNode(true) as HTMLElement;
              hClone.querySelector('.header-actions')?.remove();
              const text = hClone.textContent?.trim();
              if (text) headerPath.push(text);
            }
          }
          prev = prev.previousElementSibling;
        }
        current = current.parentElement;
        if (current?.classList.contains('markdown-body')) break;
      }

      const headingText = headerPath.reverse().join(' › ');
      const id = el.id || `search-el-${index}`;

      blocks.push({
        id,
        rawText,
        lowerText: rawText.toLowerCase(),
        element: el,
        headingContext: headingText
      });
    });

    return blocks;
  }, [guideRefreshTrigger]);

  // Fast in-memory search over pre-indexed blocks
  const results = useMemo(() => {
    if (!debouncedQuery.trim() || debouncedQuery.length < 2) return [];

    const searchTerms = debouncedQuery.toLowerCase().split(/\s+/).filter(t => t.length > 0);
    if (searchTerms.length === 0) return [];

    const matched: { id: string; snippetHtml: string; element: HTMLElement; headingContext?: string }[] = [];

    for (const block of indexedBlocks) {
      const matchesAll = searchTerms.every(term => block.lowerText.includes(term));
      if (!matchesAll) continue;

      const firstTermIndex = block.lowerText.indexOf(searchTerms[0]);
      const start = Math.max(0, firstTermIndex - 35);
      const end = Math.min(block.rawText.length, firstTermIndex + 90);

      let snippet = block.rawText.slice(start, end);
      if (start > 0) snippet = '...' + snippet;
      if (end < block.rawText.length) snippet = snippet + '...';

      let highlighted = snippet;
      searchTerms.forEach(term => {
        const regex = new RegExp(`(${term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')})`, 'gi');
        highlighted = highlighted.replace(
          regex,
          '<mark class="bg-[var(--accent-color)]/30 text-[var(--accent-color)] font-semibold px-0.5 rounded">$1</mark>'
        );
      });

      matched.push({
        id: block.id,
        snippetHtml: DOMPurify.sanitize(highlighted),
        element: block.element,
        headingContext: block.headingContext
      });

      if (matched.length >= 50) break;
    }

    return matched;
  }, [debouncedQuery, indexedBlocks]);

  const handleScrollToResult = (targetEl: HTMLElement, snippetHtml: string) => {
    const triggerScroll = () => {
      let elToScroll: HTMLElement | null = targetEl;

      if (!document.body.contains(elToScroll)) {
        // Fallback search if element reference became stale
        const container = document.querySelector('.markdown-body');
        if (container) {
          const allEls = Array.from(container.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, tr')) as HTMLElement[];
          const rawSnippetText = snippetHtml.replace(/<[^>]*>?/gm, '').replace(/\.\.\./g, '').trim().slice(0, 25);
          elToScroll = allEls.find(e => e.textContent?.includes(rawSnippetText)) || null;
        }
      }

      if (elToScroll) {
        scrollToAndHighlight(elToScroll, 100);
      }
    };

    if (!isDesktop) {
      setActivePanel(null);
      setTimeout(triggerScroll, 250);
    } else {
      triggerScroll();
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex-1 flex flex-col overflow-y-auto panel-content-scroll px-3.5 sm:px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        {query.trim().length === 0 ? (
          <PanelEmptyState
            icon={Search}
            title="Поиск по путеводителю"
            description="Введите название города, отеля, места или ключевое слово в строку выше"
          />
        ) : query.trim().length < 2 ? (
          <PanelEmptyState
            icon={Search}
            title="Введите минимум 2 символа"
            description="Продолжайте вводить запрос в строку поиска выше"
          />
        ) : results.length === 0 ? (
          <PanelEmptyState
            icon={Search}
            title="Ничего не найдено"
            description="Попробуйте изменить запрос или использовать другое ключевое слово"
          />
        ) : (
          <div className="flex flex-col gap-2.5">
            {results.length > 0 && (
              <p className="text-xs text-[var(--text-muted)] mb-0.5 px-1">
                Найдено совпадений: {results.length}
              </p>
            )}
            {results.slice(0, 30).map((result) => (
              <div 
                key={result.id}
                onClick={() => handleScrollToResult(result.element, result.snippetHtml)}
                className="bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl p-3.5 cursor-pointer hover:border-[var(--border-hover)] hover:shadow-2xs transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group flex flex-col gap-1.5"
              >
                {result.headingContext && (
                  <span className="text-[11px] font-semibold text-[var(--accent-color)] uppercase tracking-wider truncate">
                    {result.headingContext}
                  </span>
                )}
                <p 
                  className="text-[14px] text-[var(--text-color)] leading-[1.5] line-clamp-3 m-0"
                  dangerouslySetInnerHTML={{ __html: result.snippetHtml }}
                />
              </div>
            ))}
            {results.length > 30 && (
              <p className="text-[13px] text-[var(--text-muted)] text-center py-3">
                Показаны первые 30 результатов, уточните запрос
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

import { useState, useMemo, useEffect, useRef } from 'react';
import { useUiStore } from '../../store/useUiStore';
import { useAppStore } from '../../store/useAppStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { Search, X } from 'lucide-react';
import DOMPurify from 'dompurify';
import { scrollToAndHighlight } from '../../lib/scroll';

interface IndexedBlock {
  id: string;
  rawText: string;
  lowerText: string;
  element: HTMLElement;
  headingContext?: string;
}

export const SearchPanel = () => {
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const guideRefreshTrigger = useAppStore((s) => s.guideRefreshTrigger);
  const isDesktop = useIsDesktop();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Small delay to ensure panel is fully visible and animation started
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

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
      <div className="w-full px-3.5 sm:px-4 pt-3 pb-2.5 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-75" />
          <input 
            ref={inputRef}
            type="search" 
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck="false"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              // Fix for iOS Safari PWA scroll jumping (mobile only)
              if (!isDesktop && typeof window !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent)) {
                setTimeout(() => {
                  window.scrollTo(0, 0);
                  document.body.scrollTop = 0;
                }, 50);
              }
            }}
            placeholder="Поиск по путеводителю…" 
            className="w-full h-[42px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl pl-9 pr-9 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] focus:shadow-[0_0_0_1px_var(--accent-color)] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]"
            autoFocus
          />
          {query && (
            <button 
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-full border-none bg-transparent flex items-center justify-center cursor-pointer transition-colors"
              title="Очистить поиск"
              aria-label="Очистить поиск"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto panel-content-scroll px-3.5 sm:px-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))]">
        {query.trim().length > 0 && query.trim().length < 2 ? (
          <div className="text-center py-10 text-[var(--text-muted)] flex flex-col items-center">
            <p className="text-sm font-medium">Введите минимум 2 символа для поиска</p>
          </div>
        ) : query.trim().length >= 2 && results.length === 0 ? (
          <div className="text-center py-10 text-[var(--text-muted)] flex flex-col items-center">
            <Search className="w-12 h-12 mb-4 opacity-20" />
            <p className="text-sm font-medium">Ничего не найдено</p>
            <p className="text-sm opacity-75 mt-1">Попробуйте изменить запрос</p>
          </div>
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

import { useMemo, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import parse, { domToReact, Element } from 'html-react-parser';
import React from 'react';
import { Maximize2, X } from 'lucide-react';
import { useUiStore, HeaderItem } from '../../store/useUiStore';
import { useDataStore } from '../../store/useDataStore';
import { useScrollLock } from '../../hooks/useScrollLock';
import { copyToClipboard, showToast } from '../../lib/toast';

interface MarkdownReaderProps {
  content: string;
}

import { vibrate } from '../../lib/haptics';
import { TripHero } from './TripHero';
import { extractTripInfo } from '../../lib/tripInfo';

const HeaderActions = ({ 
  id, 
  legacyId, 
  flatId, 
  title, 
  parentTitle 
}: { 
  id: string; 
  legacyId: string; 
  flatId?: string; 
  title: string; 
  parentTitle?: string;
}) => {
  const normTitle = title.trim().toLowerCase();
  const normParent = parentTitle ? parentTitle.trim().toLowerCase() : '';

  const isBookmarked = useDataStore((s) => 
    s.bookmarks.some((b) => {
      if (b.sectionId === id || (flatId && b.sectionId === flatId) || b.sectionId === legacyId) return true;
      if (b.id === id || b.id === legacyId || (b.id && b.id.startsWith(id + '_'))) return true;
      if (b.title && b.title.trim().toLowerCase() === normTitle) return true;
      return false;
    })
  );

  const count = useDataStore((s) => 
    s.notes.filter((n) => {
      // 1. Direct ID match
      if (n.sectionId === id || (flatId && n.sectionId === flatId)) return true;
      // 2. Legacy ID match ONLY if title matches
      if (legacyId && n.sectionId === legacyId && n.title.trim().toLowerCase() === normTitle) return true;
      // 3. Exact title match (with optional parent title check)
      if (n.title && n.title.trim().toLowerCase() === normTitle) {
        if (n.parentTitle && normParent) {
          return n.parentTitle.trim().toLowerCase() === normParent;
        }
        return true;
      }
      return false;
    }).length
  );

  const toggleBookmark = useDataStore((s) => s.toggleBookmark);
  const openNoteThread = useUiStore((s) => s.openNoteThread);

  return (
    <div className="header-actions" data-panel-trigger="true">
      <button 
        className={`action-btn btn-bookmark ${isBookmarked ? 'active-bookmark' : ''}`}
        aria-label="Закладка" 
        title="Добавить в закладки"
        onClick={(e) => { 
          e.preventDefault(); 
          e.stopPropagation(); 
          vibrate(15);
          toggleBookmark(id, title); 
          showToast(isBookmarked ? 'Удалено из закладок' : 'Добавлено в закладки');
        }}
      >
        <svg className="w-5 h-5 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill={isBookmarked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
        </svg>
      </button>

      <button 
        className={`action-btn btn-note ${count > 0 ? 'active-note' : ''}`}
        aria-label="Заметка" 
        title="Открыть заметки"
        onClick={(e) => { 
          e.preventDefault(); 
          e.stopPropagation(); 
          openNoteThread({ id, legacyId, flatId, title, parentTitle }); 
        }}
      >
        <svg className="w-5 h-5 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
        </svg>
        {count > 0 && (
          <span className="note-count-badge">{count > 9 ? '9+' : count.toString()}</span>
        )}
      </button>
    </div>
  );
};

const stripAnchorFromChildren = (children: any[]) => {
  if (!children || !Array.isArray(children)) return children;
  return children.map((child, index) => {
    if (index === children.length - 1 && child.type === 'text' && typeof child.data === 'string') {
      return {
        ...child,
        data: child.data.replace(/\{#([a-zA-Z0-9_\-]+)\}\s*$/, '').trimEnd()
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

export const MarkdownReader = React.memo(({ content }: MarkdownReaderProps) => {
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);
  useScrollLock(!!lightboxImage);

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
  const setHeaders = useUiStore(s => s.setHeaders);
  const setActiveSectionId = useUiStore(s => s.setActiveSectionId);

  const { reactContent, extractedHeaders, estimatedTime, tripInfo, firstH1Title } = useMemo(() => {
    marked.setOptions({ breaks: true });
    const rawHtml = marked.parse(content) as string;
    
    // Calculate reading time (~220 words per minute)
    const textOnly = content
      .replace(/<[^>]*>?/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#*`_~>-]/g, '')
      .trim();
    const wordCount = textOnly.split(/\s+/).filter(w => w.length > 0).length;
    const estimatedTime = Math.max(1, Math.ceil(wordCount / 220));
    

    const tripInfo = extractTripInfo(content);

    const safeHtml = DOMPurify.sanitize(rawHtml, {
      ADD_ATTR: ['target', 'id', 'data-id', 'data-flat-id', 'data-legacy-id', 'data-title', 'data-explicit-id']
    });

    let headerIndex = 0;
    const headers: HeaderItem[] = [];
    const slugCounts: Record<string, number> = {};
    const ancestorStack: Array<{ level: number; title: string; id: string; baseSlug: string }> = [];

    const options: any = {
      replace: (domNode: any) => {
        // Intercept Headers
        if (domNode instanceof Element && ['h1', 'h2', 'h3', 'h4'].includes(domNode.name)) {
          const level = parseInt(domNode.name[1], 10);
          const rawText = extractTextFromNode(domNode);

          // 1. Explicit Anchor {#my-id}
          const explicitMatch = rawText.match(/\{#([a-zA-Z0-9_\-]+)\}\s*$/);
          const explicitId = explicitMatch ? explicitMatch[1] : null;
          const cleanTitle = explicitMatch 
            ? rawText.replace(/\{#([a-zA-Z0-9_\-]+)\}\s*$/, '').trim() 
            : rawText.trim();

          // 2. Base slug with Unicode alphanumeric characters (supports Russian, English, Chinese, etc.)
          let baseSlug = cleanTitle.toLowerCase()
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
          const breadcrumb = ancestorStack.map(a => a.title).join(' › ');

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
            isExplicitId: Boolean(explicitId)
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
              data-explicit-id={explicitId ? "true" : undefined}
              className="relative group"
            >
              {domToReact(cleanedChildren as any, options)}
              <HeaderActions 
                id={id} 
                legacyId={legacyId} 
                flatId={baseSlug}
                title={cleanTitle} 
                parentTitle={parentTitle} 
              />
            </Tag>
          );
        }

        // Intercept paragraphs containing an image to prevent invalid <p><figure> nesting
        if (domNode instanceof Element && domNode.name === 'p') {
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
                    setLightboxImage({ src, alt: alt || 'Изображение' });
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
                  setLightboxImage({ src, alt: alt || 'Изображение' });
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
                  setLightboxImage({ src: href, alt: title });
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
                        onClick={(e) => { e.stopPropagation(); copyToClipboard(part, `Скопировано: ${part}`); }}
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
      }
    };

    const parsed = parse(safeHtml, options);
    const firstH1 = headers.find(h => h.level === 1);
    const firstH1Title = firstH1 ? firstH1.title : null;
    return { reactContent: parsed, extractedHeaders: headers, estimatedTime, tripInfo, firstH1Title };
  }, [content]);

  useEffect(() => {
    setHeaders(extractedHeaders);
  }, [extractedHeaders, setHeaders]);

  useEffect(() => {
    if (!containerRef.current) return;
    
    const headers = Array.from(containerRef.current.querySelectorAll('h1, h2, h3, h4'));
    if (headers.length === 0) return;

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        let currentActiveId = headers[0].id;
        const cutoff = 120; // sticky header + some padding
        
        for (let i = 0; i < headers.length; i++) {
          const rect = headers[i].getBoundingClientRect();
          if (rect.top <= cutoff) {
            currentActiveId = headers[i].id;
          } else {
            break;
          }
        }
        
        if (useUiStore.getState().activeSectionId !== currentActiveId) {
          setActiveSectionId(currentActiveId);
        }
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    // Run once on mount to set initial state
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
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
      <div ref={containerRef} className="markdown-body">
        {reactContent}
      </div>

      {lightboxImage && createPortal(
        <div 
          data-modal-layer="true"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.alt || "Просмотр фотографии"}
          className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 cursor-pointer select-none animate-fade-in pointer-events-auto"
          style={{
            WebkitTouchCallout: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
          }}
          onClick={() => setLightboxImage(null)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <img 
            src={lightboxImage.src} 
            alt={lightboxImage.alt || "Увеличенное фото"} 
            draggable={false}
            className="max-w-full max-h-full object-contain select-none shadow-2xl rounded-lg cursor-default" 
            style={{
              WebkitTouchCallout: 'none',
              userSelect: 'none',
            } as React.CSSProperties}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          />
          <button 
            type="button"
            className="absolute top-[max(1rem,env(safe-area-inset-top,1rem))] right-4 text-white/80 hover:text-white p-2.5 border-none bg-black/50 hover:bg-black/70 rounded-full cursor-pointer z-10 transition-colors"
            onClick={(e) => { 
              e.stopPropagation(); 
              setLightboxImage(null); 
            }}
            aria-label="Закрыть"
          >
            <X className="w-6 h-6" />
          </button>
        </div>,
        document.body
      )}
    </div>
  );
});

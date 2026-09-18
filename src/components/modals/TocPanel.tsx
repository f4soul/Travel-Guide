import { useEffect, useRef } from 'react';
import { useUiStore } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { List } from 'lucide-react';
import { scrollToAndHighlight } from '../../lib/scroll';

export const TocPanel = () => {
  const { headers, activeSectionId, setActivePanel } = useUiStore();
  const isDesktop = useIsDesktop();
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (activeSectionId && listRef.current) {
      const activeEl = listRef.current.querySelector('button[data-active="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
      }
    }
  }, []);

  const handleScrollTo = (id: string) => {
    if (!isDesktop) {
      setActivePanel(null);
      setTimeout(() => {
        scrollToAndHighlight(id, 100);
      }, 250);
    } else {
      scrollToAndHighlight(id, 100);
    }
  };

  if (headers.length === 0) {
    return (
      <div className="text-center py-12 px-6 text-[var(--text-muted)] flex flex-col items-center justify-center my-auto">
        <List className="w-12 h-12 mb-3.5 opacity-20" />
        <p className="text-sm font-semibold text-[var(--text-color)]">Заголовки не найдены</p>
      </div>
    );
  }

  return (
    <ul ref={listRef} className="list-none p-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] m-0 h-full overflow-y-auto panel-content-scroll flex flex-col gap-3">
      {headers.map((header) => {
        let liClasses = '';
        let btnClasses = 'block w-full text-left rounded-lg p-4 transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] no-underline cursor-pointer border hover:shadow-[0_2px_4px_rgba(0,0,0,0.05)]';
        
        const isActive = activeSectionId === header.id;
        if (header.level === 1) {
          btnClasses += isActive 
             ? ' text-[var(--accent-color)] text-[15px] font-bold bg-[var(--surface-color)] border-[var(--accent-color)]' 
             : ' text-[var(--text-color)] text-[15px] font-bold bg-[var(--surface-color)] border-[var(--border-color)] hover:border-[var(--text-muted)]';
        } else {
          btnClasses += isActive
            ? ' text-[var(--accent-color)] text-[14px] font-bold bg-[var(--surface-color)] border-[var(--accent-color)]'
            : ' text-[var(--text-muted)] text-[14px] font-medium bg-[var(--bg-color)] border-[var(--border-color)] hover:border-[var(--text-muted)] hover:bg-[var(--surface-color)] hover:text-[var(--text-color)]';
          
          if (header.level === 2) liClasses += ' ml-3';
          if (header.level === 3) liClasses += ' ml-6';
        }
        
        return (
          <li key={header.id} className={liClasses}>
            <button 
              onClick={() => handleScrollTo(header.id)}
              className={btnClasses}
              data-active={isActive}
            >
              {header.title}
            </button>
          </li>
        );
      })}
    </ul>
  );
};

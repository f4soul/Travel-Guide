import { Book, Search, Bookmark, MessageSquare, Map } from "lucide-react";
import { useUiStore, PanelType } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  isActive?: boolean;
  hint?: string;
}

const NavItem = ({ icon, label, onClick, isActive, hint }: NavItemProps) => (
  <button aria-label={label} 
    onClick={onClick}
    className={`bg-none border-none flex flex-col items-center justify-center p-0 cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.92] shrink-0
      /* Mobile sizing */
      min-w-[56px] min-h-[48px] py-1 gap-1
      /* Desktop sizing in 100px column */
      md:w-[76px] md:py-2.5 md:px-1 md:rounded-xl md:gap-1.5
      ${isActive 
        ? 'text-[var(--accent-color)] opacity-100 md:bg-[var(--highlight-bg)] font-semibold' 
        : 'text-[var(--text-muted)] opacity-75 hover:opacity-100 hover:text-[var(--text-color)] md:hover:bg-[var(--surface-color)]/70'
      }
    `}
  >
    <div className={`w-6 h-6 md:w-5 md:h-5 [&>svg]:w-full [&>svg]:h-full ${isActive ? '[&>svg]:stroke-[2.5px]' : '[&>svg]:stroke-[2px]'}`}>
      {icon}
    </div>
    <span className="inline text-[11px] md:text-[10px] font-medium md:font-semibold md:uppercase tracking-tight md:tracking-[0.04em] leading-none text-center">
      {label}
    </span>
    {hint && (
      <span className="hidden md:inline-block text-[9px] font-semibold text-[var(--text-muted)] bg-[var(--highlight-bg)] border border-[var(--border-color)] px-1.5 py-0.5 rounded-md leading-none select-none mt-0.5">
        {hint}
      </span>
    )}
  </button>
);

export const BottomNav = () => {
  const activePanel = useUiStore((s) => s.activePanel);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const openNotesList = useUiStore((s) => s.openNotesList);
  const closePanel = useUiStore((s) => s.closePanel);
  const isDesktop = useIsDesktop();
  const isMac = typeof navigator !== 'undefined' ? /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac/.test(navigator.userAgent) : false;

  const handleToggle = (panel: PanelType) => {
    if (panel === 'notes') {
      if (activePanel === 'notes') closePanel();
      else openNotesList();
      return;
    }
    if (activePanel === panel) closePanel(); else setActivePanel(panel);
  };

  return (
    <nav data-panel-navigation style={{ scrollbarWidth: 'none' }} className="
      fixed z-[100] md:z-[105] bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] flex items-center shadow-[0_10px_30px_rgba(0,0,0,0.12)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.6)]
      
      /* Mobile: Bottom Floating Bar */
      bottom-[calc(16px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 flex-row rounded-2xl px-2 sm:px-3 py-2 w-[calc(100%-24px)] max-w-sm justify-between gap-1 sm:gap-2 overflow-x-auto snap-x no-scrollbar
      
      /* Desktop: Left Sidebar */
      md:top-[var(--header-height)] md:bottom-0 md:left-0 md:translate-x-0 md:flex-col md:justify-start md:pt-6 md:w-[100px] md:min-w-[100px] md:max-w-none md:h-[calc(100dvh-var(--header-height))] md:rounded-none md:border-t-0 md:border-l-0 md:border-b-0 md:border-r md:shadow-none md:bg-[var(--bg-color)] md:gap-4 md:px-0 md:py-0
    ">
      <NavItem 
        icon={<Book />} 
        label="Оглавление" 
        onClick={() => handleToggle('toc')} 
        isActive={activePanel === 'toc'}
      />
      <NavItem 
        icon={<Search />} 
        label="Поиск" 
        onClick={() => handleToggle('search')}
        isActive={activePanel === 'search'}
        hint={isDesktop ? (isMac ? "⌘K" : "Ctrl+K") : undefined}
      />
      <NavItem 
        icon={<Bookmark />} 
        label="Закладки" 
        onClick={() => handleToggle('bookmarks')} 
        isActive={activePanel === 'bookmarks'}
      />
      <NavItem 
        icon={<MessageSquare />} 
        label="Заметки" 
        onClick={() => handleToggle("notes")}
        isActive={activePanel === "notes"}
      />
      <NavItem 
        icon={<Map />} 
        label="Карта" 
        onClick={() => handleToggle("map")}
        isActive={activePanel === "map"}
      />

    </nav>
  );
};

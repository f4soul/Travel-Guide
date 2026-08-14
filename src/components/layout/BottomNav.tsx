import { Book, Search, Bookmark, MessageSquare } from 'lucide-react';
import { useUiStore, PanelType } from '../../store/useUiStore';

interface NavItemProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  isActive?: boolean;
}

const NavItem = ({ icon, label, onClick, isActive }: NavItemProps) => (
  <button aria-label={label} 
    onClick={onClick}
    className={`bg-none border-none flex flex-col items-center justify-center text-[10px] font-bold uppercase tracking-[0.05em] p-0 cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.92] gap-1 md:gap-2 ${
      isActive ? 'text-[var(--accent-color)] opacity-100' : 'text-[var(--text-muted)] opacity-70 hover:opacity-100'
    }`}
  >
    <div className={`w-5 h-5 [&>svg]:w-full [&>svg]:h-full ${isActive ? '[&>svg]:stroke-[2px]' : '[&>svg]:stroke-[2px]'}`}>
      {icon}
    </div>
    <span>{label}</span>
  </button>
);

export const BottomNav = () => {
  const { activePanel, setActivePanel, openNotesList, closePanel } = useUiStore();

  const handleToggle = (panel: PanelType) => {
    if (panel === 'notes') {
      if (activePanel === 'notes') closePanel();
      else openNotesList();
      return;
    }
    if (activePanel === panel) closePanel(); else setActivePanel(panel);
  };

  return (
    <nav data-panel-navigation className="
      fixed z-[100] md:z-[105] bg-[var(--surface-color)] border border-[var(--border-color)] flex items-center justify-center gap-6 shadow-[0_10px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)]
      
      /* Mobile: Bottom Floating Bar */
      bottom-[calc(24px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 flex-row rounded-2xl px-8 py-4 w-max max-w-[calc(100%-48px)]
      
      /* Desktop: Left Sidebar */
      md:top-0 md:bottom-0 md:left-0 md:translate-x-0 md:flex-col md:justify-start md:pt-[calc(var(--header-height)+24px)] md:w-[100px] md:max-w-none md:h-[100dvh] md:rounded-none md:border-t-0 md:border-l-0 md:border-b-0 md:border-r md:shadow-none md:bg-[var(--bg-color)] md:gap-8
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
        onClick={() => handleToggle('notes')} 
        isActive={activePanel === 'notes'}
      />
    </nav>
  );
};

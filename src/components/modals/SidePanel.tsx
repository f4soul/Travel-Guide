import { useEffect, useRef } from 'react';
import { X, ChevronLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUiStore } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';

interface SidePanelProps {
  title: string;
  children: React.ReactNode;
}

export const SidePanel = ({ title, children }: SidePanelProps) => {
  const { activePanel, closePanel, openNotesList, activeNoteSection } = useUiStore();
  const isOpen = activePanel !== null;
  const isDesktop = useIsDesktop();
  const panelRef = useRef<HTMLDivElement>(null);
  const justOpenedRef = useRef<boolean>(false);

  // Prevent background scrolling only for the mobile bottom sheet.
  useEffect(() => {
    if (isOpen && !isDesktop) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      document.body.classList.add('mobile-modal-open');
    } else {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.classList.remove('mobile-modal-open');
    }
    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.classList.remove('mobile-modal-open');
    };
  }, [isOpen, isDesktop]);

  // Desktop panels retain the legacy behavior: clicking outside closes the panel.
  useEffect(() => {
    if (!isOpen) return;
    justOpenedRef.current = true;
    const timer = setTimeout(() => {
      justOpenedRef.current = false;
    }, 0);

    const handleClickOutside = (event: MouseEvent) => {
      if (justOpenedRef.current) {
        justOpenedRef.current = false;
        return;
      }
      if (!isDesktop) return;
      const target = event.target as Node;
      const element = event.target as Element;
      if (
        panelRef.current?.contains(target) ||
        element.closest('[data-panel-navigation], .header-actions') ||
        !document.contains(target) // Ignore clicks on elements that were unmounted
      ) return;
      closePanel();
    };
    document.addEventListener('click', handleClickOutside);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside);
    };
  }, [isOpen, closePanel, isDesktop]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closePanel();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, closePanel]);

  return (
    <>
      {/* Overlay */}
      <div 
        className={`
          fixed inset-0 bg-black/50 backdrop-blur-[2px] z-[200] transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]
          ${isOpen ? 'opacity-100 visible' : 'opacity-0 invisible'}
          md:bg-transparent md:backdrop-blur-none md:pointer-events-none md:z-[99]
        `}
        onClick={() => closePanel()}
      />

      {/* Panel Container */}
      <div ref={panelRef} className={`side-panel ${isOpen ? 'is-open' : ''}`}>
        
        <div className="flex items-center justify-between px-6 h-[var(--header-height)] border-b border-[var(--border-color)] bg-[var(--bg-color)] rounded-t-[20px] md:rounded-none shrink-0">
          <div className="flex items-center min-w-0 flex-1 mr-2 overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              {activePanel === 'notes' && activeNoteSection ? (
                <motion.button 
                  key="thread-title"
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 8 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  onClick={() => openNotesList()}
                  className="flex items-center gap-1.5 bg-transparent border-none text-[var(--text-color)] p-0 cursor-pointer hover:opacity-80 transition-opacity font-semibold text-[18px] leading-none min-w-0 max-w-full text-left"
                >
                  <ChevronLeft className="w-6 h-6 -ml-2 shrink-0 text-[var(--accent-color)]" />
                  <span className="truncate">{activeNoteSection.title}</span>
                </motion.button>
              ) : (
                <motion.h2 
                  key="panel-title"
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  className="text-[18px] font-bold m-0 text-[var(--text-color)] leading-none truncate"
                >
                  {title}
                </motion.h2>
              )}
            </AnimatePresence>
          </div>
          <button 
            onClick={() => closePanel()}
            aria-label="Закрыть панель"
            className="w-8 h-8 p-0 flex items-center justify-center rounded-full hover:bg-[var(--surface-color)] text-[var(--text-muted)] transition-colors border-none bg-transparent cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 flex flex-col overflow-hidden relative">
          {children}
        </div>
      </div>
    </>
  );
};

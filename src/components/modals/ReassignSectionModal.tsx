import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Check, BookOpen, AlertCircle } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';
import { useDataStore, Note } from '../../store/useDataStore';
import { showToast } from '../../lib/toast';
import { vibrate } from '../../lib/haptics';

interface ReassignSectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  notesToReassign: Note[];
  currentTitle: string;
  onSuccess?: (newSectionId: string, newTitle: string, newParentTitle?: string) => void;
}

export const ReassignSectionModal = ({
  isOpen,
  onClose,
  notesToReassign,
  currentTitle,
  onSuccess
}: ReassignSectionModalProps) => {
  const { headers } = useUiStore();
  const { reassignSectionNotes } = useDataStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHeaderId, setSelectedHeaderId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  // Filter headers by search query
  const filteredHeaders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return headers;
    return headers.filter(h => 
      h.title.toLowerCase().includes(query) || 
      (h.breadcrumb && h.breadcrumb.toLowerCase().includes(query))
    );
  }, [headers, searchQuery]);

  const selectedHeader = useMemo(() => {
    return headers.find(h => h.id === selectedHeaderId);
  }, [headers, selectedHeaderId]);

  const handleConfirm = async () => {
    if (!selectedHeader || notesToReassign.length === 0 || isSubmitting) return;

    setIsSubmitting(true);
    vibrate(15);
    try {
      await reassignSectionNotes(
        notesToReassign,
        selectedHeader.id,
        selectedHeader.title,
        selectedHeader.parentTitle
      );
      showToast(`Заметки прикреплены к разделу «${selectedHeader.title}»`);
      onSuccess?.(selectedHeader.id, selectedHeader.title, selectedHeader.parentTitle);
      onClose();
    } catch (err) {
      console.warn("Error reassigning notes:", err);
      showToast("Не удалось переместить заметки");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div data-modal-layer="true" className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs">
        {/* Backdrop dismiss */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0"
        />

        {/* Modal Window / Bottom Sheet */}
        <motion.div 
          initial={{ y: '100%', opacity: 0.8 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '100%', opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 280 }}
          className="relative w-full max-w-lg bg-[var(--surface-color)] border border-[var(--border-color)] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[85vh] sm:max-h-[80vh] overflow-hidden z-10"
        >
          {/* Header */}
          <div className="p-4 pb-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
            <div className="min-w-0 pr-2">
              <h3 className="text-[16px] font-bold text-[var(--text-color)] m-0 truncate">
                Прикрепить к разделу
              </h3>
              <p className="text-xs text-[var(--text-muted)] m-0 mt-0.5 truncate">
                Перенос {notesToReassign.length} {notesToReassign.length === 1 ? 'заметки' : 'заметок'} из «{currentTitle}»
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--bg-color)] rounded-lg transition-colors border-none bg-transparent cursor-pointer shrink-0"
              aria-label="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Search Box */}
          <div className="p-3 border-b border-[var(--border-color)] bg-[var(--bg-color)] shrink-0">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по разделам путеводителя..."
                className="w-full bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl py-2 pl-9 pr-3 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent-color)] transition-all"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 p-1 text-[var(--text-muted)] hover:text-[var(--text-color)] border-none bg-transparent cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* List of Headers */}
          <div className="flex-1 overflow-y-auto panel-content-scroll p-3 flex flex-col gap-1.5 min-h-[220px]">
            {filteredHeaders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-[var(--text-muted)] my-auto">
                <AlertCircle className="w-8 h-8 mb-2 opacity-30" />
                <p className="text-sm font-medium">Разделы не найдены</p>
                <p className="text-xs opacity-75">Попробуйте изменить поисковый запрос</p>
              </div>
            ) : (
              filteredHeaders.map((header) => {
                const isSelected = selectedHeaderId === header.id;
                let indentClass = '';
                if (header.level === 2) indentClass = 'ml-2';
                if (header.level === 3) indentClass = 'ml-4';
                if (header.level === 4) indentClass = 'ml-6';

                return (
                  <button
                    key={header.id}
                    type="button"
                    onClick={() => {
                      vibrate(10);
                      setSelectedHeaderId(header.id);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${indentClass} ${
                      isSelected
                        ? 'bg-[var(--accent-color)]/10 border-[var(--accent-color)] text-[var(--text-color)] shadow-xs'
                        : 'bg-[var(--surface-color)] border-[var(--border-color)] text-[var(--text-color)] hover:border-[var(--text-muted)] hover:bg-[var(--bg-color)]'
                    }`}
                  >
                    <BookOpen className={`w-4 h-4 mt-0.5 shrink-0 ${isSelected ? 'text-[var(--accent-color)]' : 'text-[var(--text-muted)]'}`} />
                    <div className="flex-1 min-w-0">
                      {header.breadcrumb && (
                        <div className="text-[11px] font-medium text-[var(--text-muted)] truncate mb-0.5">
                          {header.breadcrumb}
                        </div>
                      )}
                      <div className={`text-[14px] leading-snug break-words ${isSelected ? 'font-bold text-[var(--accent-color)]' : 'font-semibold'}`}>
                        {header.title}
                      </div>
                    </div>
                    {isSelected && (
                      <div className="w-5 h-5 rounded-full bg-[var(--accent-color)] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-4 border-t border-[var(--border-color)] bg-[var(--surface-color)] pb-[calc(16px+env(safe-area-inset-bottom,0px))] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              disabled={!selectedHeaderId || isSubmitting}
              onClick={handleConfirm}
              className="px-5 py-2 text-sm font-semibold text-white bg-[var(--accent-color)] hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none rounded-xl border-none shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
            >
              {isSubmitting ? 'Сохранение...' : 'Прикрепить'}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

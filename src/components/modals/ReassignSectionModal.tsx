import React, { useState, useMemo } from 'react';
import { Search, X, Check, BookOpen, AlertCircle } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';
import { useDataStore, Note } from '../../store/useDataStore';
import { showToast } from '../../lib/toast';
import { vibrate } from '../../lib/haptics';
import { Modal } from '../ui/Modal';

interface ReassignSectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  notesToReassign: Note[];
  currentTitle: string;
  onSuccess?: (newSectionId: string, newTitle: string, newParentTitle?: string) => void;
}

export const ReassignSectionModal: React.FC<ReassignSectionModalProps> = ({
  isOpen,
  onClose,
  notesToReassign,
  currentTitle,
  onSuccess
}) => {
  const { headers } = useUiStore();
  const { reassignSectionNotes } = useDataStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHeaderId, setSelectedHeaderId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  const footerActions = (
    <>
      <button
        type="button"
        onClick={onClose}
        disabled={isSubmitting}
        className="min-h-[44px] px-5 py-2.5 bg-[var(--surface-color)] text-[var(--text-color)] font-medium rounded-xl border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer disabled:opacity-50 text-sm sm:text-base flex items-center justify-center"
      >
        Отмена
      </button>
      <button
        type="button"
        disabled={!selectedHeaderId || isSubmitting}
        onClick={handleConfirm}
        className="min-h-[44px] px-6 py-2.5 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm sm:text-base"
      >
        {isSubmitting ? 'Сохранение...' : 'Прикрепить'}
      </button>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      preventBackdropClose={isSubmitting}
      maxWidth="lg"
      title="Прикрепить к разделу"
      subtitle={`Перенос ${notesToReassign.length} ${notesToReassign.length === 1 ? 'заметки' : 'заметок'} из «${currentTitle}»`}
      icon={<BookOpen className="w-5 h-5" />}
      footer={footerActions}
    >
      <div className="flex flex-col gap-4">
        {/* Search Box */}
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по разделам путеводителя..."
            className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl py-2.5 pl-10 pr-9 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
            autoFocus
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 p-1 text-[var(--text-muted)] hover:text-[var(--text-color)] border-none bg-transparent cursor-pointer"
              aria-label="Очистить поиск"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* List of Headers */}
        <div className="flex flex-col gap-1.5 min-h-[200px]">
          {filteredHeaders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-[var(--text-muted)] my-auto">
              <AlertCircle className="w-8 h-8 mb-2 opacity-30" />
              <p className="text-sm font-medium">Разделы не найдены</p>
              <p className="text-xs opacity-75 mt-1">Попробуйте изменить поисковый запрос</p>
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
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${indentClass} ${
                    isSelected
                      ? 'bg-[var(--accent-color)]/10 border-[var(--accent-color)] text-[var(--text-color)] shadow-xs'
                      : 'bg-[var(--surface-color)] border-[var(--border-color)] text-[var(--text-color)] hover:border-[var(--border-hover)] hover:bg-[var(--highlight-bg)]'
                  }`}
                >
                  <BookOpen className={`w-4 h-4 mt-0.5 shrink-0 ${isSelected ? 'text-[var(--accent-color)]' : 'text-[var(--text-muted)]'}`} />
                  <div className="flex-1 min-w-0">
                    {header.breadcrumb && (
                      <div className="text-[11px] font-medium text-[var(--text-muted)] truncate mb-0.5">
                        {header.breadcrumb}
                      </div>
                    )}
                    <div className={`text-[14px] leading-snug break-words ${isSelected ? 'font-bold text-[var(--accent-color)]' : 'font-medium'}`}>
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
      </div>
    </Modal>
  );
};

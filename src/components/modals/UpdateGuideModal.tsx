import React, { useState, useRef } from 'react';
import { Loader2, AlertTriangle, FileText, Upload, Download } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { showToast } from '../../lib/toast';
import { motion } from 'framer-motion';
import { useScrollLock } from '../../hooks/useScrollLock';
import { downloadMarkdownGuide } from '../../lib/downloadGuide';

export const UpdateGuideModal = ({ tripCode, onClose }: { tripCode: string, onClose: () => void }) => {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { updateGuideContent, fetchGuideContent, fetchTripMeta } = useLibraryStore();
  const { triggerGuideRefresh, tripCode: currentActiveTripCode } = useAppStore();

  useScrollLock(true);

  const processSelectedFile = (selected: File) => {
    if (!selected.name.endsWith('.md') && !selected.type.includes('markdown')) {
      showToast('Пожалуйста, выберите файл .md');
      return;
    }
    if (selected.size === 0) {
      showToast('Выбранный файл пуст');
      return;
    }
    setFile(selected);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processSelectedFile(selected);
    }
  };

  const handleDownloadBackup = async () => {
    setIsDownloadingBackup(true);
    try {
      const content = await fetchGuideContent(tripCode);
      if (!content) {
        showToast('Не удалось загрузить текущий гайд');
        return;
      }
      const meta = await fetchTripMeta(tripCode);
      downloadMarkdownGuide(content, meta?.title ? `${meta.title} (копия)` : `guide-${tripCode}`, tripCode);
    } catch (err) {
      console.error(err);
      showToast('Ошибка при скачивании копии');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const handleUpdate = async () => {
    if (!file) return;
    setIsUploading(true);
    try {
      const text = await file.text();
      await updateGuideContent(tripCode, text);
      showToast('Гайд успешно обновлён');
      if (tripCode === currentActiveTripCode) {
        triggerGuideRefresh();
      }
      onClose();
    } catch (e) {
      console.error(e);
      showToast('Ошибка при обновлении гайда');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    // 1. Outer container (positioning layer): fixed, z-[1000], coordinates, pointer-events-none, zero CSS transitions
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm pointer-events-auto"
        onClick={() => !isUploading && onClose()}
      />
      {/* 2. Inner container (animation layer): pointer-events-auto, transform-gpu, spring physics */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16, transition: { duration: 0.15, ease: 'easeIn' } }}
        transition={{ type: 'spring', damping: 25, stiffness: 350 }}
        className="pointer-events-auto transform-gpu will-change-[transform,opacity] w-full max-w-md max-h-[85vh] bg-[var(--surface-color)] rounded-3xl shadow-2xl border border-[var(--border-color)] flex flex-col relative z-10 overflow-hidden"
      >
        <div className="p-6 overflow-y-auto min-h-0">
          <h2 className="text-xl font-semibold text-[var(--text-color)] mb-4 shrink-0">
            Обновить содержимое гайда
          </h2>
          
          <div className="bg-yellow-500/10 border border-yellow-500/20 text-yellow-600 dark:text-yellow-500 text-sm p-4 rounded-xl mb-4 flex gap-3 shrink-0">
            <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <p>
              Это заменит текущий текст гайда новым. Заметки и закладки останутся, но если структура заголовков изменится (добавятся/удалятся разделы ближе к началу документа), некоторые старые заметки могут визуально привязаться не к тому разделу, что раньше — сама заметка не потеряется, но её место в списке может сместиться.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={isDownloadingBackup}
            className="w-full mb-5 py-2.5 px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] text-xs font-medium text-[var(--text-color)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isDownloadingBackup ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)]" />
            ) : (
              <Download className="w-4 h-4 text-[var(--accent-color)]" />
            )}
            <span>Скачать текущую версию перед заменой (.md)</span>
          </button>

          <div
            className={`border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all shrink-0 ${
              isDragging
                ? 'border-[var(--accent-color)] bg-[var(--highlight-bg)] scale-[1.01]'
                : file
                ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/5'
                : 'border-[var(--border-color)] hover:bg-[var(--highlight-bg)]'
            }`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const droppedFile = e.dataTransfer.files?.[0];
              if (droppedFile) {
                processSelectedFile(droppedFile);
              }
            }}
          >
            {file ? (
              <>
                <FileText className="w-8 h-8 text-[var(--accent-color)] mb-2" />
                <p className="text-sm font-medium text-[var(--text-color)]">{file.name}</p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Перетащите другой файл или нажмите для выбора
                </p>
              </>
            ) : (
              <>
                <Upload className="w-8 h-8 text-[var(--text-muted)] mb-2" />
                <p className="text-sm font-medium text-[var(--text-color)]">
                  {isDragging ? 'Отпустите файл здесь' : 'Перетащите или выберите файл'}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Формат Markdown (.md)
                </p>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,text/markdown"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        <div className="p-4 bg-[var(--highlight-bg)] border-t border-[var(--border-color)] flex gap-3 shrink-0 rounded-b-2xl">
          <button
            onClick={onClose}
            disabled={isUploading}
            className="flex-1 py-2.5 rounded-lg font-medium text-[var(--text-color)] bg-[var(--surface-color)] border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            Отмена
          </button>
          <button
            onClick={handleUpdate}
            disabled={!file || isUploading}
            className="flex-1 py-2.5 rounded-lg font-medium text-white bg-[var(--accent-color)] hover:opacity-90 active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
          >
            {isUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Заменить'}
          </button>
        </div>
      </motion.div>
    </div>
  );
};

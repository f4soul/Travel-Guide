import React, { useState, useRef } from 'react';
import { Loader2, AlertTriangle, FileText, Upload, Download, RefreshCw } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { showToast } from '../../lib/toast';
import { downloadMarkdownGuide } from '../../lib/downloadGuide';
import { Modal } from '../ui/Modal';

interface UpdateGuideModalProps {
  tripCode: string;
  onClose: () => void;
  isOpen?: boolean;
}

export const UpdateGuideModal: React.FC<UpdateGuideModalProps> = ({
  tripCode,
  onClose,
  isOpen = true,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { updateGuideContent, fetchGuideContent, fetchTripMeta } = useLibraryStore();
  const { triggerGuideRefresh, tripCode: currentActiveTripCode } = useAppStore();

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

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const footerActions = (
    <>
      <button
        type="button"
        onClick={onClose}
        disabled={isUploading}
        className="min-h-[44px] px-5 py-2.5 bg-[var(--surface-color)] text-[var(--text-color)] font-medium rounded-xl border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer disabled:opacity-50 text-sm sm:text-base flex items-center justify-center"
      >
        Отмена
      </button>
      <button
        type="submit"
        disabled={!file || isUploading}
        className="min-h-[44px] px-6 py-2.5 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm sm:text-base"
      >
        {isUploading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Обновление...</span>
          </>
        ) : (
          'Заменить'
        )}
      </button>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      preventBackdropClose={isUploading}
      maxWidth="lg"
      title="Обновить путеводитель"
      subtitle="Замена Markdown-содержимого поездки"
      icon={<RefreshCw className="w-5 h-5" />}
      footer={footerActions}
      onSubmit={handleUpdate}
    >
      <div className="flex flex-col gap-5">
        {/* Warning Callout */}
        <div className="bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs sm:text-sm p-4 rounded-2xl flex gap-3 leading-relaxed">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-amber-500" />
          <p>
            Это действие обновит текст путеводителя. Ваши заметки и закладки сохранятся, но при изменении структуры заголовков их визуальная привязка к разделам может скорректироваться.
          </p>
        </div>

        {/* Backup Download Button */}
        <button
          type="button"
          onClick={handleDownloadBackup}
          disabled={isDownloadingBackup}
          className="w-full py-3 px-4 rounded-xl border border-[var(--border-color)] bg-[var(--highlight-bg)] hover:bg-[var(--surface-color)] text-xs sm:text-sm font-medium text-[var(--text-color)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          {isDownloadingBackup ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)]" />
          ) : (
            <Download className="w-4 h-4 text-[var(--accent-color)]" />
          )}
          <span>Скачать текущую копию перед заменой (.md)</span>
        </button>

        {/* Dropzone */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
            Новый файл путеводителя (.md)
          </label>
          <div
            className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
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
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-color)]/10 text-[var(--accent-color)] flex items-center justify-center mb-2">
                  <FileText className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[var(--text-color)] break-all">{file.name}</p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  {(file.size / 1024).toFixed(1)} КБ • Нажмите или перетащите для замены
                </p>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[var(--highlight-bg)] text-[var(--text-muted)] flex items-center justify-center mb-2 border border-[var(--border-color)]">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[var(--text-color)]">
                  {isDragging ? 'Отпустите файл здесь' : 'Перетащите или выберите новый файл'}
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
      </div>
    </Modal>
  );
};

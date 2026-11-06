import React, { useState, useRef, useEffect } from 'react';
import {
  Loader2,
  AlertTriangle,
  FileText,
  Upload,
  Download,
  RefreshCw,
  ClipboardPaste,
  FileEdit,
  Check,
  Calendar,
  MapPin,
} from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { showToast } from '../../lib/toast';
import { downloadMarkdownGuide } from '../../lib/downloadGuide';
import {
  invalidateTripInfo,
  extractTripInfo,
  cacheTripInfo,
  formatTripDates,
  TripInfo,
} from '../../lib/tripInfo';
import {
  isSupportedGuideFile,
  convertFileToMarkdown,
  convertClipboardToMarkdown,
  countMarkdownSections,
  SupportedFormat,
} from '../../lib/guideConverter';
import { setCachedGuide } from '../../lib/guideCache';
import { Modal } from '../ui/Modal';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { AnimateHeight } from '../ui/AnimateHeight';
import { motion, AnimatePresence } from 'framer-motion';

interface UpdateGuideModalProps {
  tripCode: string;
  onClose: () => void;
  onOpenEditor?: (tripCode: string) => void;
  isOpen?: boolean;
}

const FORMAT_LABELS: Record<SupportedFormat, string> = {
  md: 'MD',
  docx: 'DOCX',
  pdf: 'PDF',
  html: 'HTML',
  txt: 'TXT',
};

export const UpdateGuideModal: React.FC<UpdateGuideModalProps> = ({
  tripCode,
  onClose,
  onOpenEditor,
  isOpen = true,
}) => {
  const [sourceMode, setSourceMode] = useState<'file' | 'paste'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [isConvertingFile, setIsConvertingFile] = useState(false);
  const [detectedFormat, setDetectedFormat] = useState<SupportedFormat | null>(null);
  const [markdownContent, setMarkdownContent] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [sectionsCount, setSectionsCount] = useState(0);
  const [parsedPreview, setParsedPreview] = useState<TripInfo | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setSourceMode('file');
      setFile(null);
      setIsConvertingFile(false);
      setDetectedFormat(null);
      setMarkdownContent('');
      setPastedText('');
      setSectionsCount(0);
      setParsedPreview(null);
      setIsDragging(false);
    }
  }

  useEffect(() => {
    if (isOpen) return;
    const timer = setTimeout(() => {
      setSourceMode('file');
      setFile(null);
      setIsConvertingFile(false);
      setDetectedFormat(null);
      setMarkdownContent('');
      setPastedText('');
      setSectionsCount(0);
      setParsedPreview(null);
      setIsDragging(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const { updateGuideContent, fetchGuideContent, fetchTripMeta, updateTripMeta, libraryTrips } = useLibraryStore();
  const { triggerGuideRefresh, tripCode: currentActiveTripCode, setTripCode } = useAppStore();
  const openGuideEditor = useUiStore((s) => s.openGuideEditor);
  const setShowLibrary = useUiStore((s) => s.setShowLibrary);

  const applyConverted = (md: string, format: SupportedFormat) => {
    setMarkdownContent(md);
    setDetectedFormat(format);
    setSectionsCount(countMarkdownSections(md));
    const info = extractTripInfo(md);
    setParsedPreview(info?.title || info?.route || info?.dateFrom ? info : null);
  };

  const processSelectedFile = async (selected: File) => {
    if (!isSupportedGuideFile(selected)) {
      showToast('Поддерживаются форматы: .md, .docx, .pdf, .txt, .html');
      return;
    }
    if (selected.size === 0) {
      showToast('Выбранный файл пуст');
      return;
    }
    setFile(selected);
    setIsConvertingFile(true);
    try {
      const res = await convertFileToMarkdown(selected);
      applyConverted(res.markdown, res.format);
      if (res.format !== 'md') {
        showToast(`Файл ${FORMAT_LABELS[res.format]} автоматически преобразован в Markdown`);
      }
    } catch (err: any) {
      console.warn(err);
      showToast(err?.message || 'Ошибка чтения файла');
      setFile(null);
    } finally {
      setIsConvertingFile(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processSelectedFile(selected);
    }
  };

  const handleSmartPasteEvent = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const htmlData = e.clipboardData?.getData('text/html');
    const plainData = e.clipboardData?.getData('text/plain');
    if (htmlData && /<(?:h[1-6]|table|ul|ol|blockquote|strong|b)/i.test(htmlData)) {
      e.preventDefault();
      const res = convertClipboardToMarkdown(htmlData, plainData);
      setPastedText(res.markdown);
      applyConverted(res.markdown, res.format);
      showToast('Структура и таблицы распознаны из буфера обмена');
    }
  };

  const handlePasteTextChange = (raw: string) => {
    setPastedText(raw);
    if (!raw.trim()) {
      setMarkdownContent('');
      setParsedPreview(null);
      setSectionsCount(0);
      return;
    }
    const res = convertClipboardToMarkdown(null, raw);
    applyConverted(res.markdown, res.format);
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
      downloadMarkdownGuide(
        content,
        meta?.title ? `${meta.title} (копия)` : `guide-${tripCode}`,
        tripCode
      );
    } catch (err) {
      console.error(err);
      showToast('Ошибка при скачивании копии');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const handleOpenInAppEditor = () => {
    if (onOpenEditor) {
      onClose();
      onOpenEditor(tripCode);
      return;
    }
    if (tripCode !== currentActiveTripCode) {
      setTripCode(tripCode);
    }
    setShowLibrary(false);
    onClose();
    setTimeout(() => {
      openGuideEditor(null);
    }, 120);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markdownContent.trim()) return;
    setIsUploading(true);
    try {
      await updateGuideContent(tripCode, markdownContent);
      await setCachedGuide(tripCode, markdownContent);
      invalidateTripInfo(tripCode);
      const info = extractTripInfo(markdownContent);
      cacheTripInfo(tripCode, info);
      if (info?.title) {
        const currentTrip = libraryTrips.find((t) => t.tripCode === tripCode);
        if (currentTrip && currentTrip.meta.title !== info.title) {
          await updateTripMeta(tripCode, { title: info.title });
        }
      }
      showToast('Путеводитель успешно обновлён');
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
        className="h-[42px] px-5 bg-[var(--surface-color)] text-[var(--text-color)] font-semibold rounded-xl border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer disabled:opacity-50 text-sm flex items-center justify-center"
      >
        Отмена
      </button>
      <button
        type="submit"
        disabled={!markdownContent.trim() || isUploading || isConvertingFile}
        className="h-[42px] px-5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-[opacity,transform] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm"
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
      subtitle="Замена из файла, текста или правка в редакторе"
      icon={<RefreshCw className="w-5 h-5" />}
      footer={footerActions}
      onSubmit={handleUpdate}
    >
      <div className="flex flex-col gap-3.5">
        {/* Warning Callout */}
        <div className="bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs sm:text-sm p-3.5 rounded-xl flex gap-3 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <p>
            Это действие обновит текст путеводителя. Ваши заметки и закладки сохранятся, но при изменении структуры заголовков их привязка к разделам скорректируется.
          </p>
        </div>

        {/* Быстрые действия: Открыть встроенный редактор или Скачать резервную копию */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleOpenInAppEditor}
            className="h-[42px] px-3.5 rounded-xl border border-[var(--accent-color)]/35 bg-[var(--accent-color)]/8 hover:bg-[var(--accent-color)]/14 text-xs sm:text-sm font-semibold text-[var(--text-color)] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileEdit className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
            <span className="truncate">Открыть редактор</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={isDownloadingBackup}
            className="h-[42px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--highlight-bg)] hover:bg-[var(--surface-color)] text-xs sm:text-sm font-semibold text-[var(--text-color)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isDownloadingBackup ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-color)] shrink-0" />
            ) : (
              <Download className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
            )}
            <span className="truncate">Скачать копию (.md)</span>
          </button>
        </div>

        {/* Переключатель источника: Файл | Вставить текст */}
        <SegmentedTabs
          size="sm"
          value={sourceMode}
          onChange={setSourceMode}
          options={[
            { value: 'file', label: 'Загрузить файл', icon: <Upload className="w-3.5 h-3.5" /> },
            {
              value: 'paste',
              label: 'Вставить текст',
              icon: <ClipboardPaste className="w-3.5 h-3.5" />,
            },
          ]}
        />

        <AnimateHeight>
          <AnimatePresence mode="popLayout" initial={false}>
            {sourceMode === 'file' ? (
              <motion.div
                key="update-file"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeOut' } }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
              >
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Новый файл (.md, .docx, .pdf, .txt, .html)
                </label>
                <div
                  className={`border-2 border-dashed rounded-xl py-2.5 px-3.5 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-[var(--accent-color)] bg-[var(--highlight-bg)]'
                      : file && markdownContent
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
                      <div className="w-9 h-9 rounded-xl bg-[var(--accent-color)]/10 text-[var(--accent-color)] flex items-center justify-center shrink-0">
                        {isConvertingFile ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[var(--text-color)] truncate">
                            {file.name}
                          </p>
                          {detectedFormat && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase bg-[var(--accent-color)]/15 text-[var(--accent-color)] shrink-0">
                              {FORMAT_LABELS[detectedFormat]}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {(file.size / 1024).toFixed(1)} КБ • {sectionsCount} разд.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-9 h-9 rounded-xl bg-[var(--highlight-bg)] text-[var(--text-muted)] flex items-center justify-center shrink-0 border border-[var(--border-color)]">
                        <Upload className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--text-color)] leading-snug">
                          {isDragging ? 'Отпустите файл здесь' : 'Перетащите или выберите новый файл'}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Word (.docx), PDF (.pdf), Текст (.txt), HTML (.html) или Markdown (.md)
                        </p>
                      </div>
                    </>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".md,.markdown,.docx,.pdf,.txt,.html,.htm,text/markdown,text/plain,text/html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="update-paste"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeOut' } }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
              >
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Вставьте новый текст путеводителя
                </label>
                <textarea
                  value={pastedText}
                  onPaste={handleSmartPasteEvent}
                  onChange={(e) => handlePasteTextChange(e.target.value)}
                  rows={5}
                  placeholder="Вставьте текст из Google Docs, Notion или ответа ИИ..."
                  className="w-full min-h-[120px] max-h-[220px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl p-3 text-xs sm:text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors resize-y leading-relaxed"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </AnimateHeight>

        {/* Превью распознанного паспорта */}
        {markdownContent && (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--highlight-bg)]/70 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-color)]">
                <FileText className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span>Распознано:</span>
              </span>
              {parsedPreview?.route && parsedPreview.route.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)] truncate">
                  <MapPin className="w-3 h-3 text-[var(--accent-color)] shrink-0" />
                  <span className="truncate">{parsedPreview.route.join(' → ')}</span>
                </span>
              )}
              {parsedPreview?.dateFrom && parsedPreview?.dateTo && (
                <span className="inline-flex items-center gap-1 text-[var(--text-color)] font-medium tabular-nums">
                  <Calendar className="w-3 h-3 text-[var(--accent-color)] shrink-0" />
                  <span>{formatTripDates(parsedPreview.dateFrom, parsedPreview.dateTo)}</span>
                </span>
              )}
            </div>
            <span className="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
              {sectionsCount} разд.
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
};

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileEdit,
  Loader2,
  Heading2,
  Heading3,
  Bold,
  Italic,
  List,
  ListTodo,
  Quote,
  Code,
  Table,
  Plus,
  Calendar,
  MapPin,
  FileText,
  Maximize2,
  Minimize2,
  Eye,
} from 'lucide-react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { Modal } from '../ui/Modal';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { Select } from '../ui/Select';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useAppStore } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { showToast } from '../../lib/toast';
import {
  extractTripInfo,
  cacheTripInfo,
  invalidateTripInfo,
  setCachedOfflineReady,
  formatTripDates,
  formatShortTripTitle,
} from '../../lib/tripInfo';
import { getCachedGuide, setCachedGuide } from '../../lib/guideCache';
import { convertClipboardToMarkdown } from '../../lib/guideConverter';
import {
  parseMarkdownSections,
  replaceMarkdownSection,
  MarkdownSectionSlice,
} from '../../lib/guideTemplates';
import { normalizeTitle } from '../../lib/sectionMatcher';

interface GuideEditorModalProps {
  isOpen: boolean;
  tripCode: string;
  /** Если передан, используется сразу; иначе загружается по tripCode из кэша/облака без смены активной поездки */
  initialContent?: string;
  initialSection?: { title: string; level?: number } | null;
  onClose: () => void;
  onSaved?: (newContent: string) => void;
}

interface SelectionSnapshot {
  start: number;
  end: number;
  scrollTop: number;
  hasInteracted: boolean;
}

export const GuideEditorModal: React.FC<GuideEditorModalProps> = ({
  isOpen,
  tripCode,
  initialContent = '',
  initialSection = null,
  onClose,
  onSaved,
}) => {
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [baselineContent, setBaselineContent] = useState(initialContent);
  const [fullMarkdown, setFullMarkdown] = useState(initialContent);
  const [selectedSectionIdx, setSelectedSectionIdx] = useState<number | 'all'>('all');
  const [editorText, setEditorText] = useState(initialContent);
  const [isSaving, setIsSaving] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);

  // Храним актуальную позицию курсора и скролла textarea, чтобы при вставке шаблонов
  // или перерисовке React браузер никогда не сбрасывал скролл в конец документа
  const selectionRef = useRef<SelectionSnapshot>({
    start: 0,
    end: 0,
    scrollTop: 0,
    hasInteracted: false,
  });

  // Очередь синхронного восстановления курсора и скролла в useLayoutEffect (до отрисовки кадра)
  const pendingRestoreRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
  } | null>(null);

  const { updateGuideContent, fetchGuideContent, updateTripMeta, libraryTrips } = useLibraryStore();
  const { triggerGuideRefresh, tripCode: currentActiveTripCode } = useAppStore();

  const sections = useMemo(() => parseMarkdownSections(fullMarkdown), [fullMarkdown]);

  const recordTextareaState = () => {
    const el = textareaRef.current;
    if (!el) return;
    selectionRef.current = {
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
      scrollTop: el.scrollTop ?? 0,
      hasInteracted: true,
    };
  };

  const applyInitialMarkdown = useCallback(
    (content: string) => {
      setBaselineContent(content);
      setFullMarkdown(content);
      selectionRef.current = { start: 0, end: 0, scrollTop: 0, hasInteracted: false };
      pendingRestoreRef.current = { start: 0, end: 0, scrollTop: 0 };

      const parsed = parseMarkdownSections(content);
      if (initialSection?.title && parsed.length > 0) {
        const targetNorm = normalizeTitle(initialSection.title);
        const found = parsed.find((s) => normalizeTitle(s.title) === targetNorm);
        if (found) {
          setSelectedSectionIdx(found.index);
          setEditorText(found.content);
          return;
        }
      }

      setSelectedSectionIdx('all');
      setEditorText(content);
    },
    [initialSection]
  );

  // Синхронизация и (при необходимости) автономная подгрузка гайда в момент открытия окна (false -> true)
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setShowDiscardConfirm(false);
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setViewMode('edit');
    setShowDiscardConfirm(false);

    if (initialContent) {
      setIsLoadingContent(false);
      applyInitialMarkdown(initialContent);
      return;
    }

    if (!tripCode) return;

    let cancelled = false;
    setIsLoadingContent(true);

    (async () => {
      try {
        const cached = await getCachedGuide(tripCode);
        if (cancelled) return;
        if (cached) {
          setIsLoadingContent(false);
          applyInitialMarkdown(cached);
          return;
        }
        const remote = await fetchGuideContent(tripCode);
        if (cancelled) return;
        applyInitialMarkdown(remote || '');
      } catch (err) {
        console.warn('Failed to load guide for editor:', err);
        if (!cancelled) {
          showToast('Не удалось загрузить текст путеводителя');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingContent(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, tripCode, initialContent, applyInitialMarkdown, fetchGuideContent]);

  // Синхронное восстановление каретки и scrollTop ДО отрисовки кадра браузером.
  useLayoutEffect(() => {
    const pending = pendingRestoreRef.current;
    const el = textareaRef.current;
    if (!pending || !el || viewMode !== 'edit' || isLoadingContent) return;

    pendingRestoreRef.current = null;
    el.focus({ preventScroll: true });
    try {
      el.setSelectionRange(pending.start, pending.end);
    } catch {}
    el.scrollTop = pending.scrollTop;

    selectionRef.current = {
      start: pending.start,
      end: pending.end,
      scrollTop: pending.scrollTop,
      hasInteracted: true,
    };
  }, [editorText, selectedSectionIdx, viewMode, isLoadingContent]);

  // Вычисляем итоговый полный документ с учётом текущих правок в активной секции
  const computeMergedMarkdown = useCallback((): string => {
    if (selectedSectionIdx === 'all') {
      return editorText;
    }
    const sec = sections.find((s) => s.index === selectedSectionIdx);
    if (!sec) return fullMarkdown;
    return replaceMarkdownSection(fullMarkdown, sec, editorText);
  }, [selectedSectionIdx, editorText, sections, fullMarkdown]);

  const isDirty = useMemo(() => {
    if (isLoadingContent) return false;
    const merged = computeMergedMarkdown();
    return merged.trim() !== baselineContent.trim();
  }, [isLoadingContent, computeMergedMarkdown, baselineContent]);

  const handleRequestClose = useCallback(() => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  }, [isSaving, isDirty, onClose]);

  const handleSwitchSection = (nextIdx: number | 'all') => {
    const updatedFull = computeMergedMarkdown();
    setFullMarkdown(updatedFull);
    selectionRef.current = { start: 0, end: 0, scrollTop: 0, hasInteracted: false };
    pendingRestoreRef.current = { start: 0, end: 0, scrollTop: 0 };

    if (nextIdx === 'all') {
      setSelectedSectionIdx('all');
      setEditorText(updatedFull);
    } else {
      const freshSections = parseMarkdownSections(updatedFull);
      const target = freshSections[nextIdx] || freshSections[0];
      if (target) {
        setSelectedSectionIdx(target.index);
        setEditorText(target.content);
      }
    }
  };

  const resolveCaretRange = () => {
    const el = textareaRef.current;
    if (!el) {
      return { start: editorText.length, end: editorText.length, savedScrollTop: 0 };
    }
    const rawStart = el.selectionStart;
    const rawEnd = el.selectionEnd;
    const savedScrollTop = el.scrollTop;

    const isDefaultEndCaret =
      !selectionRef.current.hasInteracted &&
      rawStart === editorText.length &&
      rawEnd === editorText.length &&
      savedScrollTop === 0;

    const start = isDefaultEndCaret
      ? 0
      : selectionRef.current.hasInteracted
        ? rawStart
        : selectionRef.current.start;
    const end = isDefaultEndCaret
      ? 0
      : selectionRef.current.hasInteracted
        ? rawEnd
        : selectionRef.current.end;

    return { start, end, savedScrollTop };
  };

  const insertSnippet = (prefix: string, suffix = '', defaultText = '') => {
    const el = textareaRef.current;
    if (!el) {
      setEditorText((prev) => `${prev}\n${prefix}${defaultText}${suffix}`);
      return;
    }

    const { start, end, savedScrollTop } = resolveCaretRange();
    const selected = editorText.slice(start, end) || defaultText;
    const replacement = `${prefix}${selected}${suffix}`;
    const next = editorText.slice(0, start) + replacement + editorText.slice(end);

    const nextCursorStart = start + prefix.length;
    const nextCursorEnd = start + prefix.length + selected.length;

    pendingRestoreRef.current = {
      start: nextCursorStart,
      end: nextCursorEnd,
      scrollTop: savedScrollTop,
    };

    setEditorText(next);
  };

  const insertRawAtCursor = (textToInsert: string) => {
    const { start, end, savedScrollTop } = resolveCaretRange();
    const next = editorText.slice(0, start) + textToInsert + editorText.slice(end);
    const nextPos = start + textToInsert.length;

    pendingRestoreRef.current = {
      start: nextPos,
      end: nextPos,
      scrollTop: savedScrollTop,
    };
    setEditorText(next);
  };

  const handleSmartPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const htmlData = e.clipboardData?.getData('text/html');
    const plainData = e.clipboardData?.getData('text/plain');
    if (htmlData && /<(?:h[1-6]|table|ul|ol|blockquote)/i.test(htmlData)) {
      e.preventDefault();
      const res = convertClipboardToMarkdown(htmlData, plainData);
      if (res.markdown) {
        insertRawAtCursor(res.markdown);
        showToast('Таблицы и разметка распознаны из буфера обмена');
      }
    }
  };

  const handleAddNewDayOrSection = () => {
    const updatedFull = computeMergedMarkdown();
    const dayMatches = updatedFull.match(/^##\s+День\s+(\d+)/gim);
    const nextDayNum = dayMatches ? dayMatches.length + 1 : 1;
    const newBlock = `\n\n## День ${nextDayNum} · Новый маршрут\n\n- **09:30** — Утренняя точка маршрута и завтрак.\n- **14:00** — Основная локация дня.\n- **19:00** — Вечерняя прогулка и ужин.\n`;

    if (selectedSectionIdx === 'all') {
      const trimmed = editorText.trimEnd();
      const nextText = `${trimmed}${newBlock}`;
      const cursorPos = trimmed.length + 5; // Сразу на заголовке нового дня
      const el = textareaRef.current;
      pendingRestoreRef.current = {
        start: cursorPos,
        end: cursorPos,
        scrollTop: el ? el.scrollHeight : 0,
      };
      setEditorText(nextText);
    } else {
      const nextFull = `${updatedFull.trimEnd()}${newBlock}`;
      setFullMarkdown(nextFull);
      const freshSections = parseMarkdownSections(nextFull);
      const lastSec = freshSections[freshSections.length - 1];
      if (lastSec) {
        pendingRestoreRef.current = { start: 0, end: 0, scrollTop: 0 };
        setSelectedSectionIdx(lastSec.index);
        setEditorText(lastSec.content);
      }
    }
    if (viewMode !== 'edit') {
      setViewMode('edit');
    }
    showToast(`Добавлен «День ${nextDayNum}» в конец маршрута`);
  };

  const previewHtml = useMemo(() => {
    if (viewMode !== 'preview') return '';
    marked.setOptions({ breaks: true });
    const raw = marked.parse(editorText || '*Пусто*') as string;
    const sanitized = DOMPurify.sanitize(raw);
    return sanitized.replace(
      /<table>([\s\S]*?)<\/table>/gi,
      '<div class="table-wrapper"><table>$1</table></div>'
    );
  }, [viewMode, editorText]);

  const previewInfo = useMemo(() => {
    const merged = selectedSectionIdx === 'all' ? editorText : computeMergedMarkdown();
    return extractTripInfo(merged);
  }, [editorText, selectedSectionIdx, computeMergedMarkdown]);

  const saveGuide = async () => {
    if (isSaving || isLoadingContent) return;
    const finalMarkdown = computeMergedMarkdown().trim();
    if (!finalMarkdown) {
      showToast('Текст путеводителя не может быть пустым');
      return;
    }

    setIsSaving(true);
    try {
      await updateGuideContent(tripCode, finalMarkdown);
      await setCachedGuide(tripCode, finalMarkdown);
      invalidateTripInfo(tripCode);
      const info = extractTripInfo(finalMarkdown);
      cacheTripInfo(tripCode, info);
      setCachedOfflineReady(tripCode, true);

      // Если обновился заголовок путеводителя, синхронизируем его и в метаданных карточки Библиотеки
      if (info?.title) {
        const currentTrip = libraryTrips.find((t) => t.tripCode === tripCode);
        if (currentTrip && currentTrip.meta.title !== info.title) {
          await updateTripMeta(tripCode, { title: info.title });
        }
      }

      if (tripCode === currentActiveTripCode) {
        triggerGuideRefresh();
      }
      setBaselineContent(finalMarkdown);
      onSaved?.(finalMarkdown);
      showToast('Путеводитель сохранён');
      onClose();
    } catch (err) {
      console.error(err);
      showToast('Не удалось сохранить изменения');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveGuide();
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!isSaving && editorText.trim()) {
        void saveGuide();
      }
      return;
    }
    if (isMod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      insertSnippet('**', '**', 'важный текст');
      return;
    }
    if (isMod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      insertSnippet('*', '*', 'курсив');
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !isMod && !e.altKey) {
      e.preventDefault();
      insertRawAtCursor('  ');
    }
  };

  const activeSectionObj: MarkdownSectionSlice | undefined =
    selectedSectionIdx === 'all'
      ? undefined
      : sections.find((s) => s.index === selectedSectionIdx);

  const footerActions = (
    <>
      <button
        type="button"
        onClick={handleRequestClose}
        disabled={isSaving}
        className="h-[42px] px-5 bg-[var(--surface-color)] text-[var(--text-color)] font-semibold rounded-xl border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer disabled:opacity-50 text-sm flex items-center justify-center"
      >
        Отмена
      </button>
      <button
        type="submit"
        disabled={isSaving || isLoadingContent || !editorText.trim()}
        className="h-[42px] px-5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-[opacity,transform] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm"
      >
        {isSaving ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Сохранение...</span>
          </>
        ) : (
          'Сохранить'
        )}
      </button>
    </>
  );

  // Предотвращаем потерю фокуса у textarea при клике по кнопкам панели инструментов
  const preventFocusLoss = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
  };

  const headerExpandButton = (
    <button
      type="button"
      onClick={() => setIsExpanded((v) => !v)}
      className="p-1.5 sm:p-2 hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-xl transition-colors active:scale-90 cursor-pointer shrink-0 border-none bg-transparent inline-flex items-center justify-center"
      title={isExpanded ? 'Компактный размер окна' : 'Широкий / Полноэкранный режим'}
      aria-label={isExpanded ? 'Компактный размер окна' : 'Широкий / Полноэкранный режим'}
    >
      {isExpanded ? <Minimize2 className="w-4 h-4 text-[var(--accent-color)]" /> : <Maximize2 className="w-4 h-4" />}
    </button>
  );

  const sectionSelectOptions = useMemo(() => [
    {
      value: 'all',
      label: `Весь путеводитель (${sections.length} разд.)`,
      badge: 'Все',
    },
    ...sections.map((sec) => ({
      value: String(sec.index),
      label: sec.title,
      badge: sec.level === 1 ? 'Паспорт' : sec.level === 2 ? 'H2' : 'H3',
      indentLevel: sec.level,
    })),
  ], [sections]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleRequestClose}
        preventBackdropClose={isSaving}
        showHandle={!isExpanded}
        maxWidth={isExpanded ? '5xl' : '3xl'}
        className={`${
          isExpanded
            ? '!h-[100dvh] !max-h-[100dvh] !rounded-none !border-t-0 sm:!h-[88vh] sm:!max-h-[88vh] sm:!rounded-[2rem] sm:!border'
            : '!h-[86dvh] !max-h-[86dvh] sm:!h-[80vh] sm:!max-h-[80vh]'
        } transition-[max-width,height,max-height,border-radius] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
        bodyClassName="!overflow-hidden flex flex-col p-3.5 sm:p-5"
        title={activeSectionObj ? `Раздел: ${activeSectionObj.title}` : 'Редактор путеводителя'}
        subtitle={
          activeSectionObj
            ? 'Быстрое редактирование выбранного блока с синхронизацией в облако'
            : 'Редактирование структуры, маршрута, таблиц и разделов (Ctrl+S — сохранить)'
        }
        subtitleClassName="hidden sm:block"
        icon={<FileEdit className="w-5 h-5" />}
        headerActions={headerExpandButton}
        footer={footerActions}
        onSubmit={handleSave}
      >
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 sm:gap-2.5">
          {/* Мобильная раскладка (< sm): 2 строки — полный заголовок раздела на 1-й строке, компактный 30px ряд кнопок на 2-й */}
          <div className="sm:hidden shrink-0 flex flex-col gap-1">
            <Select
              className="w-full"
              triggerClassName="h-[36px]"
              value={selectedSectionIdx === 'all' ? 'all' : String(selectedSectionIdx)}
              onChange={(val) => {
                handleSwitchSection(val === 'all' ? 'all' : parseInt(val, 10));
              }}
              ariaLabel="Выбор раздела для редактирования"
              options={sectionSelectOptions}
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={handleAddNewDayOrSection}
                disabled={isLoadingContent}
                className="shrink-0 h-[30px] px-3 rounded-lg border border-[var(--border-color)] bg-[var(--highlight-bg)] hover:bg-[var(--surface-color)] text-xs font-semibold text-[var(--text-color)] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 box-border leading-none"
                title="Добавить новый день в конец путеводителя"
                aria-label="Добавить день"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span>День</span>
              </button>

              <SegmentedTabs
                size="xs"
                fullWidth={true}
                className="h-[30px] box-border flex-1"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: 'edit', label: 'Текст' },
                  { value: 'preview', label: 'Превью' },
                ]}
              />
            </div>
          </div>

          {/* Десктопная раскладка (>= sm): единая горизонтальная строка */}
          <div className="hidden sm:flex shrink-0 items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <Select
                className="flex-1 min-w-0"
                triggerClassName="h-[42px]"
                value={selectedSectionIdx === 'all' ? 'all' : String(selectedSectionIdx)}
                onChange={(val) => {
                  handleSwitchSection(val === 'all' ? 'all' : parseInt(val, 10));
                }}
                ariaLabel="Выбор раздела для редактирования"
                options={sectionSelectOptions}
              />

              <button
                type="button"
                onMouseDown={preventFocusLoss}
                onClick={handleAddNewDayOrSection}
                disabled={isLoadingContent}
                className="shrink-0 h-[42px] px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--highlight-bg)] hover:bg-[var(--surface-color)] text-sm font-semibold text-[var(--text-color)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 box-border"
                title="Добавить новый день в конец путеводителя"
                aria-label="Добавить день"
              >
                <Plus className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                <span>День</span>
              </button>
            </div>

            <SegmentedTabs
              size="sm"
              fullWidth={false}
              className="h-[42px] box-border shrink-0"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'edit', label: 'Текст' },
                { value: 'preview', label: 'Превью' },
              ]}
            />
          </div>

          {/* Лаконичная статус-строка паспорта (на смартфонах скрыта, освобождая место для текста) */}
          {previewInfo && (previewInfo.title || previewInfo.route || previewInfo.dateFrom) && (
            <div className="hidden sm:flex shrink-0 rounded-xl border border-[var(--border-color)] bg-[var(--highlight-bg)]/50 px-3 py-2 text-xs items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                {previewInfo.title && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-color)] shrink-0 max-w-[42%] sm:max-w-[36%] truncate">
                    <FileText className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">{formatShortTripTitle(previewInfo.title)}</span>
                  </span>
                )}

                {previewInfo.dateFrom && previewInfo.dateTo && (
                  <>
                    {previewInfo.title && (
                      <span className="text-[var(--text-muted)]/40 shrink-0" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-[var(--text-color)]/90 font-medium tabular-nums shrink-0">
                      <Calendar className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                      <span>{formatTripDates(previewInfo.dateFrom, previewInfo.dateTo)}</span>
                    </span>
                  </>
                )}

                {previewInfo.route && previewInfo.route.length > 0 && (
                  <>
                    {(previewInfo.title || (previewInfo.dateFrom && previewInfo.dateTo)) && (
                      <span
                        className="hidden md:inline text-[var(--text-muted)]/40 shrink-0"
                        aria-hidden="true"
                      >
                        ·
                      </span>
                    )}
                    <span
                      className="hidden md:inline-flex items-center gap-1 text-[var(--text-muted)] min-w-0 truncate"
                      title={previewInfo.route.join(' → ')}
                    >
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                      <span className="truncate">{previewInfo.route.join(' → ')}</span>
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isDirty && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/25 text-[11px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>Изменено</span>
                  </span>
                )}
                <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                  {sections.length} разд.
                </span>
              </div>
            </div>
          )}

          {/* Единый монолитный контейнер редактора / превью со встроенной верхней панелью без внешней прокрутки */}
          <div className="flex-1 min-h-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] overflow-hidden flex flex-col focus-within:border-[var(--accent-color)]/60 transition-colors">
            {/* Встроенная верхняя панель инструментов фиксированной высоты h-9 sm:h-10 */}
            <div className="h-9 sm:h-10 px-1.5 sm:px-2 border-b border-[var(--border-color)] bg-[var(--highlight-bg)]/65 flex items-center justify-between gap-1 shrink-0">
              {viewMode === 'edit' ? (
                <div className="flex items-center justify-between gap-0.5 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] min-w-0 flex-1">
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('\n## ', '\n', 'Заголовок раздела')}
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Вставить заголовок раздела (H2)"
                  >
                    <Heading2 className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Раздел</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('\n### ', '\n', 'Подзаголовок')}
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Вставить подзаголовок (H3)"
                  >
                    <Heading3 className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Подзаголовок</span>
                  </button>

                  <span className="w-px h-3.5 sm:h-4 bg-[var(--border-color)] mx-0.5 shrink-0" aria-hidden="true" />

                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('**', '**', 'важный текст')}
                    className="shrink-0 w-7 h-7 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center justify-center transition-colors cursor-pointer border-none bg-transparent"
                    title="Жирный шрифт (Ctrl+B)"
                    aria-label="Жирный шрифт"
                  >
                    <Bold className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('*', '*', 'курсив')}
                    className="shrink-0 w-7 h-7 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center justify-center transition-colors cursor-pointer border-none bg-transparent"
                    title="Курсив (Ctrl+I)"
                    aria-label="Курсив"
                  >
                    <Italic className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                  </button>

                  <span className="w-px h-3.5 sm:h-4 bg-[var(--border-color)] mx-0.5 shrink-0" aria-hidden="true" />

                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('\n- ', '', 'Пункт маршрута')}
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Маркированный список"
                  >
                    <List className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Список</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('\n- [ ] ', '', 'Задача или билет')}
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Чек-лист"
                  >
                    <ListTodo className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Чек-лист</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('\n> ', '\n', 'Совет или важная деталь')}
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Цитата / Совет"
                  >
                    <Quote className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Совет</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() => insertSnippet('`', '`', 'Точный адрес или название')}
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Копируемый в 1 тап блок"
                  >
                    <Code className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Код</span>
                  </button>
                  <button
                    type="button"
                    onMouseDown={preventFocusLoss}
                    onClick={() =>
                      insertSnippet(
                        '\n| Время | Локация | Детали |\n| --- | --- | --- |\n| 10:00 | ',
                        ' | Билеты онлайн |\n',
                        'Центральная площадь'
                      )
                    }
                    className="shrink-0 whitespace-nowrap h-7 px-1.5 sm:px-2 rounded-lg text-xs font-semibold text-[var(--text-color)] hover:bg-[var(--surface-color)] inline-flex items-center gap-1 transition-colors cursor-pointer border-none bg-transparent"
                    title="Вставить таблицу"
                  >
                    <Table className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="hidden sm:inline">Таблица</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between w-full px-1.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-muted)] truncate">
                    <Eye className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">
                      Предпросмотр разметки
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewMode('edit')}
                    className="text-xs font-semibold text-[var(--accent-color)] hover:underline cursor-pointer bg-transparent border-none shrink-0 ml-2"
                  >
                    К тексту
                  </button>
                </div>
              )}
            </div>

            {/* Рабочая область: заполняет всё оставшееся пространство окна без второй полосы прокрутки */}
            {isLoadingContent ? (
              <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-2.5 text-[var(--text-muted)]">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-color)]" />
                <span className="text-xs font-medium">Загрузка текста путеводителя...</span>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                {viewMode === 'edit' ? (
                  <motion.div
                    key="editor-pane"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1, ease: 'easeOut' } }}
                    transition={{ duration: 0.14, ease: 'easeOut' }}
                    className="flex-1 min-h-0 flex flex-col w-full"
                  >
                    <textarea
                      ref={textareaRef}
                      value={editorText}
                      onPaste={handleSmartPaste}
                      onKeyDown={handleTextareaKeyDown}
                      onChange={(e) => {
                        const el = e.currentTarget;
                        const savedScroll = el.scrollTop;
                        const savedStart = el.selectionStart ?? 0;
                        const savedEnd = el.selectionEnd ?? 0;
                        selectionRef.current = {
                          start: savedStart,
                          end: savedEnd,
                          scrollTop: savedScroll,
                          hasInteracted: true,
                        };
                        pendingRestoreRef.current = {
                          start: savedStart,
                          end: savedEnd,
                          scrollTop: savedScroll,
                        };
                        setEditorText(e.target.value);
                      }}
                      onSelect={recordTextareaState}
                      onClick={recordTextareaState}
                      onKeyUp={recordTextareaState}
                      onScroll={recordTextareaState}
                      placeholder="Введите или вставьте текст путеводителя (таблицы из Word/Excel/Notion преобразуются автоматически)..."
                      className="flex-1 min-h-0 w-full bg-transparent border-none p-3.5 sm:p-4 text-xs sm:text-sm font-mono leading-relaxed text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none resize-none overflow-y-auto panel-content-scroll"
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="preview-pane"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.1, ease: 'easeOut' } }}
                    transition={{ duration: 0.14, ease: 'easeOut' }}
                    className="flex-1 min-h-0 w-full overflow-y-auto panel-content-scroll p-4 sm:p-5 markdown-body text-sm"
                    dangerouslySetInnerHTML={{ __html: previewHtml }}
                  />
                )}
              </AnimatePresence>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={showDiscardConfirm}
        title="Несохранённые изменения"
        description="В тексте путеводителя есть несохранённые правки. Выйти из редактора без сохранения?"
        confirmText="Выйти"
        cancelText="Остаться"
        variant="warning"
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={() => {
          setShowDiscardConfirm(false);
          onClose();
        }}
      />
    </>
  );
};


import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  useLayoutEffect,
} from 'react';
import {
  FileEdit,
  Plus,
  Eye,
  Code2,
  RotateCcw,
  Save,
  Maximize2,
  Minimize2,
  ChevronDown,
  Sparkles,
  Check,
  Layers,
  Heading2,
  Heading3,
  Bold,
  Italic,
  List,
  Table2,
  Lightbulb,
  Link2,
  Minus,
  Compass,
  Clock,
  Search,
  ArrowUp,
  ArrowDown,
  X,
  MoveUp,
  MoveDown,
  Replace,
  Loader2,
  Copy,
  Columns2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import parse, { domToReact, Element, type HTMLReactParserOptions } from 'html-react-parser';
import { ScrollableTable } from '../guide/ScrollableTable';
import { useAppStore } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { Modal } from '../ui/Modal';
import { AnimateHeight } from '../ui/AnimateHeight';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { ConfirmDialog } from '../common/ConfirmDialog';
import {
  parseMarkdownSections,
  replaceMarkdownSection,
  canMoveMarkdownSection,
  moveMarkdownSection,
  type MarkdownSectionSlice,
} from '../../lib/guideTemplates';
import {
  extractTripInfo,
  invalidateTripInfo,
  cacheTripInfo,
  setCachedOfflineReady,
} from '../../lib/tripInfo';
import { convertClipboardToMarkdown } from '../../lib/guideConverter';
import { getCachedGuide, getCachedGuideSync, setCachedGuide } from '../../lib/guideCache';
import {
  backdropFade,
  inlineActionLeft,
  inlineActionRight,
  inputClearBtn,
  modalPanel,
  panelSectionFade,
  popoverTop,
  selectList,
  statusFlip,
} from '../../lib/motionPresets';
import { formatFlagsInHtml } from '../../lib/flagEmoji';
import { showToast } from '../../lib/toast';
import { vibrate } from '../../lib/haptics';

type EditorViewMode = 'edit' | 'preview';
type ExpandedDesktopMode = 'split' | 'edit' | 'preview';

const VIEW_MODE_OPTIONS: {
  value: EditorViewMode;
  label: React.ReactNode;
  icon?: React.ReactNode;
}[] = [
  { value: 'edit', label: 'Текст', icon: <Code2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> },
  { value: 'preview', label: 'Превью', icon: <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> },
];

const EXPANDED_DESKTOP_MODE_OPTIONS: {
  value: ExpandedDesktopMode;
  label: React.ReactNode;
  icon?: React.ReactNode;
}[] = [
  {
    value: 'split',
    label: 'Сплит',
    icon: <Columns2 className="w-3.5 h-3.5 shrink-0" />,
  },
  {
    value: 'edit',
    label: 'Текст',
    icon: <Code2 className="w-3.5 h-3.5 shrink-0" />,
  },
  {
    value: 'preview',
    label: 'Превью',
    icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
  },
];

export interface GuideEditorModalProps {
  isOpen: boolean;
  tripCode: string;
  initialContent?: string;
  initialSection?: { title: string; level?: number } | null;
  onClose: () => void;
  onSaved?: (newMarkdown: string) => void;
}

interface ToolbarAction {
  id: string;
  label: string;
  shortLabel: string;
  title: string;
  icon: React.ReactNode;
  mode: 'wrap' | 'line' | 'block';
  prefix: string;
  suffix?: string;
  placeholder?: string;
  group: 'primary' | 'secondary';
}

/**
 * Инструменты редактора организованы в единую компактную строку на всех разрешениях:
 * 1. `primary` — базовое форматирование (H2, H3 · Жирный, Курсив · Список) иконками без подписей слева.
 * 2. `secondary` — структурные блоки путеводителя и разметки (7 шаблонов), доступные через кнопку «＋ Вставить ▾»:
 *    - на `sm+` (≥ 640px) открывается anchored-дропдаун под кнопкой;
 *    - на `< 640px` открывается нижняя шторка с заголовком «Вставить блок» и описаниями шаблонов.
 */
const MARKDOWN_TOOLBAR_ACTIONS: ToolbarAction[] = [
  {
    id: 'h2',
    label: 'Раздел H2',
    shortLabel: 'Раздел',
    title: 'Заголовок раздела H2 (день или крупный блок)',
    icon: <Heading2 className="w-4 h-4" />,
    mode: 'line',
    prefix: '## ',
    placeholder: 'Название раздела',
    group: 'primary',
  },
  {
    id: 'h3',
    label: 'Подтема H3',
    shortLabel: 'Подтема',
    title: 'Подзаголовок H3 (утро / день / вечер / локация)',
    icon: <Heading3 className="w-4 h-4" />,
    mode: 'line',
    prefix: '### ',
    placeholder: 'Утро / Локация',
    group: 'primary',
  },
  {
    id: 'bold',
    label: 'Жирный',
    shortLabel: 'Жирный',
    title: 'Жирный текст',
    icon: <Bold className="w-3.5 h-3.5" />,
    mode: 'wrap',
    prefix: '**',
    suffix: '**',
    placeholder: 'важное',
    group: 'primary',
  },
  {
    id: 'italic',
    label: 'Курсив',
    shortLabel: 'Курсив',
    title: 'Курсив',
    icon: <Italic className="w-3.5 h-3.5" />,
    mode: 'wrap',
    prefix: '*',
    suffix: '*',
    placeholder: 'акцент',
    group: 'primary',
  },
  {
    id: 'list',
    label: 'Список',
    shortLabel: 'Список',
    title: 'Маркированный список',
    icon: <List className="w-3.5 h-3.5" />,
    mode: 'line',
    prefix: '- ',
    placeholder: 'Пункт маршрута',
    group: 'primary',
  },
  // Компактная панель вставки блоков и разметки (единые монохромные иконки в тон с H2/H3/B/I)
  {
    id: 'timeline',
    label: 'Тайминг по часам',
    shortLabel: 'Тайминг',
    title: 'Вставить блок расписания по часам (Утро / День / Вечер)',
    icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
    mode: 'block',
    prefix:
      '- `09:00–11:30` — Выезд и утренний осмотр без очередей\n- `12:00–13:30` — Обед в локальном месте\n- `16:00–19:30` — Закатная смотровая точка и прогулка',
    group: 'secondary',
  },
  {
    id: 'tip',
    label: 'Совет путешественнику',
    shortLabel: 'Совет',
    title: 'Выделенный блок с советом или важным примечанием',
    icon: <Lightbulb className="w-3.5 h-3.5 shrink-0" />,
    mode: 'block',
    prefix: '> 💡 **Совет:** ',
    placeholder: 'Билеты лучше бронировать заранее за 3 дня.',
    group: 'secondary',
  },
  {
    id: 'route',
    label: 'Логистика и транспорт',
    shortLabel: 'Маршрут',
    title: 'Строка маршрута и транспорта',
    icon: <Compass className="w-3.5 h-3.5 shrink-0" />,
    mode: 'block',
    prefix: '🚆 **Как добраться:** ',
    placeholder: 'Скоростной поезд с Северного вокзала (~1 ч 20 мин).',
    group: 'secondary',
  },
  {
    id: 'code-copy',
    label: 'Копируемый адрес / код',
    shortLabel: 'Код',
    title: 'Инлайн-код (станция, адрес для такси или время, копируемые в 1 тап)',
    icon: <Copy className="w-3.5 h-3.5 shrink-0" />,
    mode: 'wrap',
    prefix: '`',
    suffix: '`',
    placeholder: 'Central Station, Exit 4',
    group: 'secondary',
  },
  {
    id: 'table',
    label: 'Таблица Markdown',
    shortLabel: 'Таблица',
    title: 'Вставить готовую Markdown-таблицу расходов / расписания',
    icon: <Table2 className="w-3.5 h-3.5 shrink-0" />,
    mode: 'block',
    prefix:
      '| Время | Локация / План | Бюджет / Детали |\n| :--- | :--- | :--- |\n| 09:00 | Выезд на локацию | Метро / такси |\n| 13:00 | Обед и отдых | Локальное кафе |',
    group: 'secondary',
  },
  {
    id: 'link',
    label: 'Ссылка / Точка на карте',
    shortLabel: 'Ссылка',
    title: 'Вставить ссылку или координату на карту',
    icon: <Link2 className="w-3.5 h-3.5 shrink-0" />,
    mode: 'wrap',
    prefix: '[',
    suffix: '](https://maps.google.com)',
    placeholder: 'Точка на карте',
    group: 'secondary',
  },
  {
    id: 'divider',
    label: 'Разделитель секций',
    shortLabel: 'Разделитель',
    title: 'Горизонтальный разделитель секций (---)',
    icon: <Minus className="w-3.5 h-3.5 shrink-0" />,
    mode: 'block',
    prefix: '---',
    group: 'secondary',
  },
];

const PRIMARY_ACTIONS = MARKDOWN_TOOLBAR_ACTIONS.filter((a) => a.group === 'primary');
const SECONDARY_ACTIONS = MARKDOWN_TOOLBAR_ACTIONS.filter((a) => a.group === 'secondary');

interface SearchMatchRange {
  start: number;
  end: number;
}

interface MarkdownHeadingOffset {
  charOffset: number;
  lineIndex: number;
  level: number;
  rawText: string;
}

/**
 * Extracts all H1–H4 headings with their exact character offsets in the Markdown text.
 * Used for VS Code-style heading-interpolated scroll synchronization between Text and Preview.
 */
function extractMarkdownHeadingOffsets(markdown: string): MarkdownHeadingOffset[] {
  const lines = markdown.split('\n');
  const result: MarkdownHeadingOffset[] = [];
  let charCursor = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^(#{1,4})\s+(.+?)\s*$/);
    if (match) {
      result.push({
        charOffset: charCursor,
        lineIndex: i,
        level: match[1].length,
        rawText: match[2].trim(),
      });
    }
    charCursor += line.length + 1;
  }

  return result;
}

function getNextDayNumberFromMarkdown(markdown: string): number {
  const matches = Array.from(markdown.matchAll(/\bДень\s+(\d{1,2})\b/gi));
  let maxDay = 0;
  for (const m of matches) {
    const num = parseInt(m[1], 10);
    if (!Number.isNaN(num) && num > maxDay) {
      maxDay = num;
    }
  }
  return maxDay + 1;
}

function buildNewDayMarkdownBlock(params: {
  dayNumber: number;
  dateLabel?: string;
  title: string;
  city?: string;
}): string {
  const datePart = params.dateLabel?.trim() ? ` (${params.dateLabel.trim()})` : '';
  const cityLine = params.city?.trim() ? `📍 База: **${params.city.trim()}**\n\n` : '';
  return `## День ${params.dayNumber}${datePart} — ${params.title.trim()}

${cityLine}* \`09:00–12:00\` — Утренний маршрут и ключевая локация без очередей.
* \`12:30–14:00\` — Обед в локальном месте и перерыв.
* \`16:30–20:00\` — Вечерняя прогулка, видовая точка на закате и ужин.`;
}

export const GuideEditorModal: React.FC<GuideEditorModalProps> = ({
  isOpen,
  tripCode,
  initialContent,
  initialSection,
  onClose,
  onSaved,
}) => {
  const { fetchGuideContent, updateGuideContent, updateTripMeta, libraryTrips } = useLibraryStore();
  const { triggerGuideRefresh, tripCode: currentActiveTripCode } = useAppStore();

  const [originalMarkdown, setOriginalMarkdown] = useState<string>('');
  const [draftMarkdown, setDraftMarkdown] = useState<string>('');
  const [isLoadingContent, setIsLoadingContent] = useState<boolean>(false);
  const [selectedSectionIndex, setSelectedSectionIndex] = useState<number | 'all'>('all');
  const [viewMode, setViewMode] = useState<EditorViewMode>('edit');
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  // В развёрнутом режиме на десктопе (lg+): 'split' (по умолчанию 40% MD / 60% Превью с iOS-ползунком), 'edit' (100% текст) или 'preview' (100% превью)
  const [desktopMode, setDesktopMode] = useState<ExpandedDesktopMode>('split');
  const [editorSplitPct, setEditorSplitPct] = useState<number>(40);
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);
  const [visibleSecondaryCount, setVisibleSecondaryCount] = useState<number>(0);
  const [isToolbarCompactSearch, setIsToolbarCompactSearch] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState<boolean>(false);
  const [isSectionMenuOpen, setIsSectionMenuOpen] = useState<boolean>(false);
  const [isAddDayPopoverOpen, setIsAddDayPopoverOpen] = useState<boolean>(false);
  const [isInsertMenuOpen, setIsInsertMenuOpen] = useState<boolean>(false);

  const [newDayNumber, setNewDayNumber] = useState<number>(1);
  const [newDayDateLabel, setNewDayDateLabel] = useState<string>('');
  const [newDayTitle, setNewDayTitle] = useState<string>('');
  const [newDayCity, setNewDayCity] = useState<string>('');

  // Search & Replace state
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isReplaceVisible, setIsReplaceVisible] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [replaceQuery, setReplaceQuery] = useState<string>('');
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(0);

  // Sync state between Text <-> Preview
  const editorScrollFractionRef = useRef<number>(0);
  const previewScrollFractionRef = useRef<number>(0);
  const editorAnchorCharOffsetRef = useRef<number>(0);
  const editorSelectionStartRef = useRef<number | null>(null);
  const hasCapturedScrollRef = useRef<boolean>(false);
  const ignoreProgrammaticPreviewScrollRef = useRef<boolean>(false);
  const lastSyncedViewModeRef = useRef<EditorViewMode>('edit');
  const editorHeadingTopsRef = useRef<number[]>([]);
  const activeScrollSourceRef = useRef<'editor' | 'preview' | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);

  // Pending scroll & selection restoration after toolbar action or inline edit
  const pendingEditorRestoreRef = useRef<{
    scrollTop: number;
    selectionStart: number;
    selectionEnd: number;
  } | null>(null);

  // Selection & scroll snapshot captured when opening the «Вставить» menu/sheet
  const insertMenuSelectionRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const splitPreviewRef = useRef<HTMLDivElement>(null);
  const sectionDropdownRef = useRef<HTMLDivElement>(null);
  const addDayPopoverRef = useRef<HTMLDivElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  const splitWorkspaceRef = useRef<HTMLDivElement>(null);
  const splitDragActiveRef = useRef<boolean>(false);
  const editorPaneRef = useRef<HTMLDivElement>(null);
  const toolbarRowRef = useRef<HTMLDivElement>(null);
  const primaryToolbarGroupRef = useRef<HTMLDivElement>(null);
  const searchToolbarBtnRef = useRef<HTMLButtonElement>(null);
  const secondaryMeasureContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Initialize state synchronously when modal opens
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      const syncInitial = initialContent || getCachedGuideSync(tripCode) || '';
      setOriginalMarkdown(syncInitial);
      setDraftMarkdown(syncInitial);
      setViewMode('edit');
      setIsExpanded(false);
      setDesktopMode('split');
      setEditorSplitPct(40);
      setIsDraggingSplit(false);
      setShowDiscardConfirm(false);
      setIsSectionMenuOpen(false);
      setIsAddDayPopoverOpen(false);
      setIsInsertMenuOpen(false);
      setIsSearchOpen(false);
      setIsReplaceVisible(false);
      setSearchQuery('');
      setReplaceQuery('');
      setActiveMatchIndex(0);

      if (initialSection?.title && syncInitial) {
        const parsed = parseMarkdownSections(syncInitial);
        const normTarget = initialSection.title.trim().toLowerCase();
        const found = parsed.find((s) => s.title.trim().toLowerCase() === normTarget);
        setSelectedSectionIndex(found ? found.index : 'all');
      } else {
        setSelectedSectionIndex('all');
      }
    }
  }

  // Handle Escape key to collapse expanded mode first before closing modal (matching NotesPanel split-view behavior)
  useEffect(() => {
    if (!isOpen || !isExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !isSearchOpen &&
        !isSectionMenuOpen &&
        !isAddDayPopoverOpen &&
        !isInsertMenuOpen
      ) {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        vibrate(6);
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isExpanded, isSearchOpen, isSectionMenuOpen, isAddDayPopoverOpen, isInsertMenuOpen]);

  // Load guide content asynchronously if not passed via `initialContent`
  useEffect(() => {
    if (!isOpen || !tripCode) return;
    editorScrollFractionRef.current = 0;
    previewScrollFractionRef.current = 0;
    editorAnchorCharOffsetRef.current = 0;
    editorSelectionStartRef.current = null;
    hasCapturedScrollRef.current = false;
    lastSyncedViewModeRef.current = 'edit';
    pendingEditorRestoreRef.current = null;

    if (initialContent) {
      setIsLoadingContent(false);
      return;
    }

    let cancelled = false;
    const loadAsync = async () => {
      const cached = await getCachedGuide(tripCode);
      if (cancelled) return;
      if (cached) {
        setOriginalMarkdown((prev) => prev || cached);
        setDraftMarkdown((prev) => prev || cached);
      } else {
        setIsLoadingContent(true);
      }

      try {
        const remote = await fetchGuideContent(tripCode);
        if (!cancelled && remote) {
          setOriginalMarkdown(remote);
          setDraftMarkdown((prev) => (prev ? prev : remote));
          await setCachedGuide(tripCode, remote);
        }
      } catch {
        // Offline fallback already handled via cache
      } finally {
        if (!cancelled) {
          setIsLoadingContent(false);
        }
      }
    };

    void loadAsync();
    return () => {
      cancelled = true;
    };
  }, [isOpen, tripCode, initialContent, fetchGuideContent]);

  const outlineSections = useMemo<MarkdownSectionSlice[]>(
    () => parseMarkdownSections(draftMarkdown),
    [draftMarkdown]
  );

  const activeSection = useMemo<MarkdownSectionSlice | null>(() => {
    if (selectedSectionIndex === 'all') return null;
    return outlineSections.find((s) => s.index === selectedSectionIndex) || null;
  }, [outlineSections, selectedSectionIndex]);

  // If selected section disappeared after manual editing, fallback to 'all'
  useEffect(() => {
    if (selectedSectionIndex !== 'all' && !activeSection) {
      setSelectedSectionIndex('all');
    }
  }, [selectedSectionIndex, activeSection]);

  const editorText = useMemo(() => {
    if (selectedSectionIndex === 'all' || !activeSection) return draftMarkdown;
    return activeSection.content;
  }, [draftMarkdown, selectedSectionIndex, activeSection]);

  const handleEditorTextChange = useCallback(
    (nextSectionText: string) => {
      if (selectedSectionIndex === 'all' || !activeSection) {
        setDraftMarkdown(nextSectionText);
      } else {
        setDraftMarkdown((prevFull) =>
          replaceMarkdownSection(prevFull, activeSection, nextSectionText)
        );
      }
    },
    [selectedSectionIndex, activeSection]
  );

  const hasUnsavedChanges = useMemo(() => {
    return draftMarkdown.trim() !== originalMarkdown.trim();
  }, [draftMarkdown, originalMarkdown]);

  /**
   * Synchronize the highlight backdrop scroll position with the textarea scroll position.
   */
  const syncBackdropScroll = useCallback(() => {
    if (!isSearchOpen) return;
    const ta = textareaRef.current;
    const bd = backdropRef.current;
    if (ta && bd) {
      bd.scrollTop = ta.scrollTop;
      bd.scrollLeft = ta.scrollLeft;
    }
  }, [isSearchOpen]);

  /**
   * Measures the exact pixel Y offset of a character index inside the textarea
   * using a hidden mirror div with identical width, font, padding, and word-wrapping.
   */
  const measureCharPixelY = useCallback(
    (charIndex: number): number => {
      const ta = textareaRef.current;
      const mirror = mirrorRef.current;
      if (!ta || !mirror) return 0;

      const clampedIndex = Math.max(0, Math.min(charIndex, editorText.length));
      mirror.style.width = `${ta.clientWidth}px`;
      mirror.textContent = editorText.slice(0, clampedIndex);

      const marker = document.createElement('span');
      marker.textContent = editorText.slice(clampedIndex, clampedIndex + 1) || '\u200b';
      mirror.appendChild(marker);

      const top = marker.offsetTop;
      mirror.textContent = '';
      return top;
    },
    [editorText]
  );

  /**
   * Binary-searches the character offset whose vertical pixel coordinate in the textarea
   * matches `targetPixelY`. Used to know which exact paragraph/heading is at the top of the editor viewport.
   */
  const findCharIndexAtPixelY = useCallback(
    (targetPixelY: number): number => {
      if (!editorText.length || targetPixelY <= 0) return 0;
      let low = 0;
      let high = editorText.length;

      while (low < high) {
        const mid = (low + high) >> 1;
        const y = measureCharPixelY(mid);
        if (y < targetPixelY) {
          low = mid + 1;
        } else {
          high = mid;
        }
      }
      return Math.max(0, Math.min(low, editorText.length));
    },
    [editorText, measureCharPixelY]
  );

  /**
   * Dedicated synchronous scroll & cursor restoration after any toolbar insertion (`applyToolbarAction`).
   * Prevents the browser from resetting `textarea.scrollTop = 0` when `editorText` updates.
   */
  useLayoutEffect(() => {
    const pending = pendingEditorRestoreRef.current;
    if (!pending) return;
    pendingEditorRestoreRef.current = null;

    const restore = () => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus({ preventScroll: true });
      const safeStart = Math.max(0, Math.min(pending.selectionStart, ta.value.length));
      const safeEnd = Math.max(0, Math.min(pending.selectionEnd, ta.value.length));
      ta.setSelectionRange(safeStart, safeEnd);
      ta.scrollTop = pending.scrollTop;
      syncBackdropScroll();
    };

    restore();
    const rafId = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(rafId);
  }, [editorText, syncBackdropScroll]);

  // Compute all case-insensitive search matches in current editorText
  const searchMatches = useMemo<SearchMatchRange[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !editorText) return [];
    const textLower = editorText.toLowerCase();
    const matches: SearchMatchRange[] = [];
    let pos = 0;
    while (pos < textLower.length) {
      const idx = textLower.indexOf(q, pos);
      if (idx === -1) break;
      matches.push({ start: idx, end: idx + q.length });
      pos = idx + Math.max(1, q.length);
      if (matches.length >= 500) break;
    }
    return matches;
  }, [editorText, searchQuery]);

  const safeActiveMatchIndex = useMemo(() => {
    if (searchMatches.length === 0) return 0;
    return Math.min(activeMatchIndex, searchMatches.length - 1);
  }, [activeMatchIndex, searchMatches.length]);

  /**
   * Renders backdrop segments with highlighted `<mark>` elements for all search matches,
   * so matches remain brightly visible even while focus is inside the Search input (just like VS Code).
   */
  const highlightedBackdropNodes = useMemo(() => {
    if (!isSearchOpen || searchMatches.length === 0) return null;

    const nodes: React.ReactNode[] = [];
    let lastIdx = 0;

    for (let i = 0; i < searchMatches.length; i++) {
      const match = searchMatches[i];
      if (match.start > lastIdx) {
        nodes.push(editorText.slice(lastIdx, match.start));
      }
      const isActive = i === safeActiveMatchIndex;
      nodes.push(
        <mark
          key={`m-${i}-${match.start}`}
          data-active-match={isActive ? 'true' : undefined}
          className={
            isActive
              ? 'bg-[var(--accent-color)]/40 text-transparent rounded-[3px] ring-2 ring-[var(--accent-color)]'
              : 'bg-amber-400/28 text-transparent rounded-[2px]'
          }
        >
          {editorText.slice(match.start, match.end)}
        </mark>
      );
      lastIdx = match.end;
    }

    if (lastIdx < editorText.length) {
      nodes.push(editorText.slice(lastIdx));
    }

    if (editorText.endsWith('\n')) {
      nodes.push('\u200b');
    }

    return nodes;
  }, [isSearchOpen, searchMatches, safeActiveMatchIndex, editorText]);

  /**
   * Scrolls the textarea so the active search match is centered in the visible viewport.
   */
  const focusSearchMatch = useCallback(
    (matchIndex: number, keepInputFocus = false) => {
      if (searchMatches.length === 0) return;
      const normalizedIdx =
        ((matchIndex % searchMatches.length) + searchMatches.length) % searchMatches.length;
      setActiveMatchIndex(normalizedIdx);
      const target = searchMatches[normalizedIdx];
      const ta = textareaRef.current;
      if (!ta || !target) return;

      editorSelectionStartRef.current = target.start;
      editorAnchorCharOffsetRef.current = target.start;

      requestAnimationFrame(() => {
        const currentTa = textareaRef.current;
        if (!currentTa) return;

        const activeMark = backdropRef.current?.querySelector(
          'mark[data-active-match="true"]'
        ) as HTMLElement | null;

        const matchTopPx = activeMark ? activeMark.offsetTop : measureCharPixelY(target.start);
        const matchHeightPx = activeMark ? activeMark.offsetHeight : 22;

        const maxScroll = Math.max(0, currentTa.scrollHeight - currentTa.clientHeight);
        const centeredScrollTop = Math.max(
          0,
          Math.min(maxScroll, matchTopPx - currentTa.clientHeight * 0.38 + matchHeightPx * 0.5)
        );

        currentTa.scrollTop = centeredScrollTop;
        syncBackdropScroll();

        if (maxScroll > 0) {
          editorScrollFractionRef.current = centeredScrollTop / maxScroll;
        }
        hasCapturedScrollRef.current = true;

        currentTa.setSelectionRange(target.start, target.end);
        if (!keepInputFocus) {
          currentTa.focus({ preventScroll: true });
        }
      });
    },
    [searchMatches, measureCharPixelY, syncBackdropScroll]
  );

  // Auto-scroll to the first match as the user types in the search box
  useEffect(() => {
    if (!isSearchOpen || viewMode !== 'edit' || searchMatches.length === 0) return;
    focusSearchMatch(0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, isSearchOpen, viewMode]);

  const handleReplaceCurrentMatch = () => {
    if (searchMatches.length === 0) return;
    const target = searchMatches[safeActiveMatchIndex];
    if (!target) return;
    vibrate(8);
    const savedScroll = textareaRef.current?.scrollTop ?? 0;
    const nextText =
      editorText.slice(0, target.start) + replaceQuery + editorText.slice(target.end);
    const newCursorPos = target.start + replaceQuery.length;
    pendingEditorRestoreRef.current = {
      scrollTop: savedScroll,
      selectionStart: newCursorPos,
      selectionEnd: newCursorPos,
    };
    handleEditorTextChange(nextText);
  };

  const handleReplaceAllMatches = () => {
    const q = searchQuery.trim();
    if (!q || searchMatches.length === 0) return;
    vibrate(12);
    const savedScroll = textareaRef.current?.scrollTop ?? 0;
    const count = searchMatches.length;
    let result = '';
    let lastIdx = 0;
    for (const match of searchMatches) {
      result += editorText.slice(lastIdx, match.start) + replaceQuery;
      lastIdx = match.end;
    }
    result += editorText.slice(lastIdx);
    pendingEditorRestoreRef.current = {
      scrollTop: savedScroll,
      selectionStart: 0,
      selectionEnd: 0,
    };
    handleEditorTextChange(result);
    showToast(`Заменено совпадений: ${count}`);
  };

  // Can we move the currently selected section up or down?
  const canMoveUp = useMemo(
    () => canMoveMarkdownSection(outlineSections, selectedSectionIndex, 'up'),
    [outlineSections, selectedSectionIndex]
  );
  const canMoveDown = useMemo(
    () => canMoveMarkdownSection(outlineSections, selectedSectionIndex, 'down'),
    [outlineSections, selectedSectionIndex]
  );

  const handleMoveActiveSection = (direction: 'up' | 'down') => {
    if (selectedSectionIndex === 'all') return;
    const res = moveMarkdownSection(draftMarkdown, selectedSectionIndex, direction);
    if (!res) return;
    vibrate(10);
    setDraftMarkdown(res.markdown);
    setSelectedSectionIndex(res.newIndex);
    showToast(direction === 'up' ? 'Раздел перемещён выше' : 'Раздел перемещён ниже');
  };

  /**
   * Computes and caches the exact pixel Y (`offsetTop`) of every H1–H4 heading inside `<textarea>`
   * at its current `clientWidth` in ONE single DOM layout pass via `mirrorRef`.
   * This powers width-independent, heading-interpolated scroll sync between Text and Preview.
   */
  const updateEditorHeadingTops = useCallback(() => {
    const ta = textareaRef.current;
    const mirror = mirrorRef.current;
    if (!ta || !mirror || ta.clientWidth <= 0) return;

    const headings = extractMarkdownHeadingOffsets(editorText);
    if (headings.length === 0) {
      editorHeadingTopsRef.current = [];
      return;
    }

    mirror.style.width = `${ta.clientWidth}px`;
    mirror.textContent = '';

    const frag = document.createDocumentFragment();
    const markers: HTMLSpanElement[] = [];
    let lastPos = 0;

    for (let i = 0; i < headings.length; i++) {
      const h = headings[i];
      if (h.charOffset > lastPos) {
        frag.appendChild(document.createTextNode(editorText.slice(lastPos, h.charOffset)));
      }
      const marker = document.createElement('span');
      marker.textContent = '\u200b';
      frag.appendChild(marker);
      markers.push(marker);
      lastPos = h.charOffset;
    }

    if (lastPos < editorText.length) {
      frag.appendChild(document.createTextNode(editorText.slice(lastPos)));
    }

    mirror.appendChild(frag);
    const tops = markers.map((m) => m.offsetTop);
    mirror.textContent = '';
    editorHeadingTopsRef.current = tops;
  }, [editorText]);

  /**
   * Maps a vertical coordinate `sourceY` from `sourcePoints` to `targetPoints`
   * using piecewise-linear interpolation between every pair of consecutive headings.
   */
  const interpolateScrollBetweenHeadingMaps = useCallback(
    (
      sourceScrollTop: number,
      sourceMaxScroll: number,
      sourceScrollHeight: number,
      sourceHeadingTops: number[],
      targetMaxScroll: number,
      targetScrollHeight: number,
      targetHeadingTops: number[]
    ): number => {
      if (sourceMaxScroll <= 0 || targetMaxScroll <= 0) return 0;
      if (sourceScrollTop <= 1) return 0;
      if (sourceScrollTop >= sourceMaxScroll - 1) return targetMaxScroll;

      const count = Math.min(sourceHeadingTops.length, targetHeadingTops.length);
      if (count === 0) {
        return (sourceScrollTop / sourceMaxScroll) * targetMaxScroll;
      }

      // Reading anchor line: smoothly transitions from 0px at top to 44px below pane header
      const readingOffset = Math.min(44, sourceScrollTop * 0.5);
      const sourceAnchorY = sourceScrollTop + readingOffset;

      let prevSrcY = 0;
      let prevDstY = 0;
      let nextSrcY = sourceScrollHeight;
      let nextDstY = targetScrollHeight;

      let idx = -1;
      for (let i = 0; i < count; i++) {
        if (sourceHeadingTops[i] <= sourceAnchorY) {
          idx = i;
        } else {
          break;
        }
      }

      if (idx === -1) {
        nextSrcY = Math.max(1, sourceHeadingTops[0]);
        nextDstY = targetHeadingTops[0];
      } else {
        prevSrcY = sourceHeadingTops[idx];
        prevDstY = targetHeadingTops[idx];
        if (idx + 1 < count) {
          nextSrcY = sourceHeadingTops[idx + 1];
          nextDstY = targetHeadingTops[idx + 1];
        }
      }

      const spanSrc = Math.max(1, nextSrcY - prevSrcY);
      const localFrac = Math.min(1, Math.max(0, (sourceAnchorY - prevSrcY) / spanSrc));
      const targetAnchorY = prevDstY + localFrac * Math.max(0, nextDstY - prevDstY);

      return Math.max(0, Math.min(targetMaxScroll, targetAnchorY - readingOffset));
    },
    []
  );

  /**
   * Synchronizes Split-View Preview scroll position to match the current Textarea scroll position by headings.
   */
  const syncSplitPreviewFromEditor = useCallback(() => {
    const ta = textareaRef.current;
    const splitPv = splitPreviewRef.current;
    if (!ta || !splitPv || !isExpanded || desktopMode !== 'split') return;

    const maxTa = Math.max(0, ta.scrollHeight - ta.clientHeight);
    const maxPv = Math.max(0, splitPv.scrollHeight - splitPv.clientHeight);
    if (maxTa <= 0 || maxPv <= 0) return;

    if (editorHeadingTopsRef.current.length === 0) {
      updateEditorHeadingTops();
    }

    const domHeadings = Array.from(splitPv.querySelectorAll<HTMLElement>('h1, h2, h3, h4'));
    const pvTops = domHeadings.map((el) => el.offsetTop);

    const targetPvScroll = interpolateScrollBetweenHeadingMaps(
      ta.scrollTop,
      maxTa,
      ta.scrollHeight,
      editorHeadingTopsRef.current,
      maxPv,
      splitPv.scrollHeight,
      pvTops
    );

    splitPv.scrollTop = targetPvScroll;
    previewScrollFractionRef.current = maxPv > 0 ? targetPvScroll / maxPv : 0;
  }, [
    isExpanded,
    desktopMode,
    updateEditorHeadingTops,
    interpolateScrollBetweenHeadingMaps,
  ]);

  const lockScrollSource = useCallback((source: 'editor' | 'preview') => {
    activeScrollSourceRef.current = source;
    if (scrollLockTimerRef.current !== null) {
      window.clearTimeout(scrollLockTimerRef.current);
    }
    scrollLockTimerRef.current = window.setTimeout(() => {
      activeScrollSourceRef.current = null;
      scrollLockTimerRef.current = null;
    }, 110);
  }, []);

  const handleTextareaScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    syncBackdropScroll();

    const maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
    const frac = maxScroll > 0 ? Math.min(1, Math.max(0, ta.scrollTop / maxScroll)) : 0;
    editorScrollFractionRef.current = frac;
    hasCapturedScrollRef.current = true;

    if (activeScrollSourceRef.current === 'preview') return;
    lockScrollSource('editor');

    // Width-independent Heading-Interpolated scroll sync for Desktop Split-View
    syncSplitPreviewFromEditor();
  };

  const handlePreviewScroll = () => {
    if (ignoreProgrammaticPreviewScrollRef.current) return;
    const pv = isExpanded && desktopMode === 'split' ? splitPreviewRef.current : previewRef.current;
    if (!pv) return;

    const maxPv = Math.max(0, pv.scrollHeight - pv.clientHeight);
    const frac = maxPv > 0 ? Math.min(1, Math.max(0, pv.scrollTop / maxPv)) : 0;
    previewScrollFractionRef.current = frac;
    editorScrollFractionRef.current = frac;
    hasCapturedScrollRef.current = true;

    // Bi-directional Heading-Interpolated scroll sync when scrolling Preview in Desktop Split-View
    if (isExpanded && desktopMode === 'split') {
      if (activeScrollSourceRef.current === 'editor') return;
      const ta = textareaRef.current;
      if (!ta) return;

      lockScrollSource('preview');
      const maxTa = Math.max(0, ta.scrollHeight - ta.clientHeight);
      if (maxTa <= 0 || maxPv <= 0) return;

      if (editorHeadingTopsRef.current.length === 0) {
        updateEditorHeadingTops();
      }

      const domHeadings = Array.from(pv.querySelectorAll<HTMLElement>('h1, h2, h3, h4'));
      const pvTops = domHeadings.map((el) => el.offsetTop);

      const targetTaScroll = interpolateScrollBetweenHeadingMaps(
        pv.scrollTop,
        maxPv,
        pv.scrollHeight,
        pvTops,
        maxTa,
        ta.scrollHeight,
        editorHeadingTopsRef.current
      );

      ta.scrollTop = targetTaScroll;
      syncBackdropScroll();
      editorScrollFractionRef.current = maxTa > 0 ? targetTaScroll / maxTa : 0;
    }
  };

  const updateTextareaCursorRef = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    editorSelectionStartRef.current = ta.selectionStart;
    editorAnchorCharOffsetRef.current = ta.selectionStart;
    hasCapturedScrollRef.current = true;
  };

  /**
   * Captures the exact anchor in the Text editor BEFORE switching to Preview.
   */
  const captureEditorAnchorBeforePreview = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;

    const maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
    const scrollFrac = maxScroll > 0 ? Math.min(1, Math.max(0, ta.scrollTop / maxScroll)) : 0;
    editorScrollFractionRef.current = scrollFrac;
    hasCapturedScrollRef.current = true;

    const selStart = ta.selectionStart;
    editorSelectionStartRef.current = selStart;

    if (typeof selStart === 'number' && selStart > 0) {
      const cursorY = measureCharPixelY(selStart);
      const isCursorInViewport =
        cursorY >= ta.scrollTop - 16 && cursorY <= ta.scrollTop + ta.clientHeight + 16;

      if (isCursorInViewport) {
        editorAnchorCharOffsetRef.current = selStart;
        return;
      }
    }

    editorAnchorCharOffsetRef.current = findCharIndexAtPixelY(ta.scrollTop + 24);
  }, [measureCharPixelY, findCharIndexAtPixelY]);

  /**
   * Captures the exact heading / section anchor in the Preview pane BEFORE switching back to Text.
   */
  const capturePreviewAnchorBeforeEdit = useCallback(() => {
    const pv = previewRef.current;
    if (!pv) return;

    const maxScroll = Math.max(0, pv.scrollHeight - pv.clientHeight);
    const scrollFrac = maxScroll > 0 ? Math.min(1, Math.max(0, pv.scrollTop / maxScroll)) : 0;
    previewScrollFractionRef.current = scrollFrac;
    editorScrollFractionRef.current = scrollFrac;
    hasCapturedScrollRef.current = true;

    const mdHeadings = extractMarkdownHeadingOffsets(editorText);
    const domHeadings = Array.from(pv.querySelectorAll('h1, h2, h3, h4')) as HTMLElement[];

    if (mdHeadings.length > 0 && domHeadings.length > 0) {
      const targetY = pv.scrollTop + 32;

      const count = Math.min(mdHeadings.length, domHeadings.length);
      let prevIdx = -1;

      for (let i = 0; i < count; i++) {
        const elTop = domHeadings[i].offsetTop;
        if (elTop <= targetY) {
          prevIdx = i;
        } else {
          break;
        }
      }

      if (prevIdx === -1) {
        const firstElTop = Math.max(1, domHeadings[0].offsetTop);
        const subRatio = Math.min(1, Math.max(0, targetY / firstElTop));
        editorAnchorCharOffsetRef.current = Math.round(mdHeadings[0].charOffset * subRatio);
        editorSelectionStartRef.current = editorAnchorCharOffsetRef.current;
        return;
      }

      const prevElTop = domHeadings[prevIdx].offsetTop;
      const nextElTop =
        prevIdx + 1 < count ? domHeadings[prevIdx + 1].offsetTop : pv.scrollHeight;

      const prevChar = mdHeadings[prevIdx].charOffset;
      const nextChar =
        prevIdx + 1 < count ? mdHeadings[prevIdx + 1].charOffset : editorText.length;

      const spanPx = Math.max(1, nextElTop - prevElTop);
      const localFrac = Math.min(1, Math.max(0, (targetY - prevElTop) / spanPx));

      editorAnchorCharOffsetRef.current = Math.round(
        prevChar + localFrac * (nextChar - prevChar)
      );
      editorSelectionStartRef.current = editorAnchorCharOffsetRef.current;
      return;
    }

    editorAnchorCharOffsetRef.current = Math.round(scrollFrac * editorText.length);
  }, [editorText]);

  const handleViewModeChange = useCallback(
    (nextMode: EditorViewMode) => {
      if (nextMode === viewMode) return;
      setIsInsertMenuOpen(false);
      if (viewMode === 'edit' && nextMode === 'preview') {
        captureEditorAnchorBeforePreview();
      } else if (viewMode === 'preview' && nextMode === 'edit') {
        capturePreviewAnchorBeforeEdit();
      }
      setViewMode(nextMode);
    },
    [viewMode, captureEditorAnchorBeforePreview, capturePreviewAnchorBeforeEdit]
  );

  /**
   * Restore scroll and cursor position ONLY when switching between 'edit' and 'preview'
   * (never when `editorText` changes during normal typing or toolbar insertions!).
   */
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (lastSyncedViewModeRef.current === viewMode) return;
    lastSyncedViewModeRef.current = viewMode;

    if (!hasCapturedScrollRef.current) return;

    if (viewMode === 'preview') {
      const applyPreviewPosition = () => {
        const pv = previewRef.current;
        if (!pv) return;

        const maxScroll = Math.max(0, pv.scrollHeight - pv.clientHeight);
        if (maxScroll <= 0) return;

        const anchorChar = editorAnchorCharOffsetRef.current;
        const mdHeadings = extractMarkdownHeadingOffsets(editorText);
        const domHeadings = Array.from(pv.querySelectorAll('h1, h2, h3, h4')) as HTMLElement[];

        let targetScrollTop: number | null = null;

        if (mdHeadings.length > 0 && domHeadings.length > 0 && editorText.length > 0) {
          const count = Math.min(mdHeadings.length, domHeadings.length);
          let prevIdx = -1;

          for (let i = 0; i < count; i++) {
            if (mdHeadings[i].charOffset <= anchorChar) {
              prevIdx = i;
            } else {
              break;
            }
          }

          if (prevIdx === -1) {
            const firstHeadingChar = Math.max(1, mdHeadings[0].charOffset);
            const firstHeadingTop = domHeadings[0].offsetTop;
            const localFrac = Math.min(1, Math.max(0, anchorChar / firstHeadingChar));
            targetScrollTop = firstHeadingTop * localFrac;
          } else {
            const prevChar = mdHeadings[prevIdx].charOffset;
            const nextChar =
              prevIdx + 1 < count ? mdHeadings[prevIdx + 1].charOffset : editorText.length;
            const spanChars = Math.max(1, nextChar - prevChar);
            const localFrac = Math.min(1, Math.max(0, (anchorChar - prevChar) / spanChars));

            const prevHeadingTop = domHeadings[prevIdx].offsetTop;
            const nextHeadingTop =
              prevIdx + 1 < count ? domHeadings[prevIdx + 1].offsetTop : pv.scrollHeight;

            targetScrollTop =
              prevHeadingTop + localFrac * Math.max(0, nextHeadingTop - prevHeadingTop) - 24;
          }
        }

        if (targetScrollTop === null || Number.isNaN(targetScrollTop)) {
          targetScrollTop = editorScrollFractionRef.current * maxScroll;
        }

        const clampedScroll = Math.max(0, Math.min(maxScroll, targetScrollTop));
        ignoreProgrammaticPreviewScrollRef.current = true;
        pv.scrollTop = clampedScroll;
        previewScrollFractionRef.current = maxScroll > 0 ? clampedScroll / maxScroll : 0;
        requestAnimationFrame(() => {
          ignoreProgrammaticPreviewScrollRef.current = false;
        });
      };

      applyPreviewPosition();
      const rafId = requestAnimationFrame(applyPreviewPosition);
      return () => cancelAnimationFrame(rafId);
    } else {
      const applyEditorPosition = () => {
        const ta = textareaRef.current;
        if (!ta) return;

        const maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
        const anchorChar = editorAnchorCharOffsetRef.current;

        let targetScrollTop = editorScrollFractionRef.current * maxScroll;
        if (anchorChar > 0 && editorText.length > 0) {
          const anchorPixelY = measureCharPixelY(anchorChar);
          targetScrollTop = Math.max(0, anchorPixelY - 36);
        }

        const clampedScroll = Math.max(0, Math.min(maxScroll, targetScrollTop));
        ta.scrollTop = clampedScroll;
        syncBackdropScroll();

        if (editorSelectionStartRef.current !== null) {
          const pos = Math.min(editorSelectionStartRef.current, ta.value.length);
          ta.setSelectionRange(pos, pos);
        }
      };

      applyEditorPosition();
      const rafId = requestAnimationFrame(applyEditorPosition);
      return () => cancelAnimationFrame(rafId);
    }
  }, [viewMode, isOpen, editorText, measureCharPixelY, syncBackdropScroll]);

  // Dynamically calculate how many SECONDARY_ACTIONS fit inline in the first toolbar row
  // Measures against editorPaneRef / toolbarRowRef (with min-w-0 on grid/flex items so children never prop the container open)
  const recalculateToolbarOverflow = useCallback(() => {
    const paneEl = editorPaneRef.current;
    const rowEl = toolbarRowRef.current;
    const primaryEl = primaryToolbarGroupRef.current;
    const searchEl = searchToolbarBtnRef.current;
    const measureContainer = secondaryMeasureContainerRef.current;
    if (!rowEl || !primaryEl || !searchEl || !measureContainer) return;

    const containerWidth = paneEl ? paneEl.clientWidth : rowEl.clientWidth;
    if (containerWidth <= 0) return;

    // Automatically compact Search button to icon-only if pane is narrower than 395px
    const compactSearch = containerWidth < 395;
    setIsToolbarCompactSearch(compactSearch);

    // Horizontal padding (px-2.5 = 20px) + dividers/margins (~28px safety buffer)
    const searchBtnWidth = compactSearch ? 28 : Math.max(66, searchEl.offsetWidth);
    const reservedFixed = primaryEl.offsetWidth + searchBtnWidth + 46;
    const availableForSecondary = Math.max(0, containerWidth - reservedFixed);

    const measureChildren = Array.from(
      measureContainer.querySelectorAll<HTMLElement>('[data-measure-secondary]')
    );
    const triggerMeasureEl = measureContainer.querySelector<HTMLElement>('[data-measure-trigger]');
    if (measureChildren.length === 0) return;

    const gapPx = 4;
    const itemWidths = measureChildren.map((el) => el.offsetWidth);
    const totalAllItemsWidth =
      itemWidths.reduce((acc, w) => acc + w, 0) +
      Math.max(0, itemWidths.length - 1) * gapPx;

    // If all 7 secondary actions fit inline without needing the overflow button
    if (totalAllItemsWidth <= availableForSecondary) {
      setVisibleSecondaryCount(SECONDARY_ACTIONS.length);
      return;
    }

    // Reserve space for the «+ Вставить ▾» button and fit as many inline tools as possible
    const triggerWidth = (triggerMeasureEl?.offsetWidth ?? 98) + gapPx + 4;
    const availableWithTrigger = Math.max(0, availableForSecondary - triggerWidth);

    let usedWidth = 0;
    let fitCount = 0;
    for (let i = 0; i < itemWidths.length; i++) {
      const needed = (fitCount > 0 ? gapPx : 0) + itemWidths[i];
      if (usedWidth + needed <= availableWithTrigger) {
        usedWidth += needed;
        fitCount++;
      } else {
        break;
      }
    }

    setVisibleSecondaryCount(fitCount);
  }, []);

  // Run overflow calculation + heading map update immediately AND across the 300ms modal max-width CSS transition
  useLayoutEffect(() => {
    if (!isOpen) return;
    recalculateToolbarOverflow();
    updateEditorHeadingTops();
    syncSplitPreviewFromEditor();

    const rafId = requestAnimationFrame(() => {
      recalculateToolbarOverflow();
      updateEditorHeadingTops();
      syncSplitPreviewFromEditor();
    });
    const t1 = window.setTimeout(() => {
      recalculateToolbarOverflow();
      updateEditorHeadingTops();
      syncSplitPreviewFromEditor();
    }, 120);
    const t2 = window.setTimeout(() => {
      recalculateToolbarOverflow();
      updateEditorHeadingTops();
      syncSplitPreviewFromEditor();
    }, 320);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [
    isOpen,
    viewMode,
    isExpanded,
    desktopMode,
    editorSplitPct,
    isLoadingContent,
    recalculateToolbarOverflow,
    updateEditorHeadingTops,
    syncSplitPreviewFromEditor,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const paneEl = editorPaneRef.current;
    const rowEl = toolbarRowRef.current;
    if ((!paneEl && !rowEl) || typeof ResizeObserver === 'undefined') {
      const handleWinResize = () => {
        recalculateToolbarOverflow();
        updateEditorHeadingTops();
        syncSplitPreviewFromEditor();
      };
      window.addEventListener('resize', handleWinResize);
      return () => window.removeEventListener('resize', handleWinResize);
    }
    const ro = new ResizeObserver(() => {
      recalculateToolbarOverflow();
      updateEditorHeadingTops();
      syncSplitPreviewFromEditor();
    });
    if (paneEl) ro.observe(paneEl);
    if (rowEl) ro.observe(rowEl);
    return () => ro.disconnect();
  }, [
    isOpen,
    isLoadingContent,
    recalculateToolbarOverflow,
    updateEditorHeadingTops,
    syncSplitPreviewFromEditor,
  ]);

  const inlineSecondaryActions = useMemo(
    () => SECONDARY_ACTIONS.slice(0, visibleSecondaryCount),
    [visibleSecondaryCount]
  );

  const overflowSecondaryActions = useMemo(
    () => SECONDARY_ACTIONS.slice(visibleSecondaryCount),
    [visibleSecondaryCount]
  );

  useEffect(() => {
    if (overflowSecondaryActions.length === 0 && isInsertMenuOpen) {
      setIsInsertMenuOpen(false);
    }
  }, [overflowSecondaryActions.length, isInsertMenuOpen]);

  // Close popovers on outside click
  useEffect(() => {
    if (!isSectionMenuOpen && !isAddDayPopoverOpen && !isInsertMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        isSectionMenuOpen &&
        sectionDropdownRef.current &&
        !sectionDropdownRef.current.contains(target)
      ) {
        setIsSectionMenuOpen(false);
      }
      if (
        isAddDayPopoverOpen &&
        addDayPopoverRef.current &&
        !addDayPopoverRef.current.contains(target)
      ) {
        setIsAddDayPopoverOpen(false);
      }
      if (
        isInsertMenuOpen &&
        insertMenuRef.current &&
        !insertMenuRef.current.contains(target)
      ) {
        setIsInsertMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isSectionMenuOpen, isAddDayPopoverOpen, isInsertMenuOpen]);

  const handleOpenAddDayPopover = () => {
    vibrate(8);
    const nextDay = getNextDayNumberFromMarkdown(draftMarkdown);
    setNewDayNumber(nextDay);
    setNewDayDateLabel('');
    setNewDayTitle('');
    setNewDayCity('');
    setIsAddDayPopoverOpen((prev) => !prev);
    setIsSectionMenuOpen(false);
    setIsInsertMenuOpen(false);
  };

  const handleInsertNewDay = (e: React.FormEvent) => {
    e.preventDefault();
    vibrate(12);
    const dayBlock = buildNewDayMarkdownBlock({
      dayNumber: newDayNumber,
      dateLabel: newDayDateLabel,
      title: newDayTitle || 'Новый маршрут и впечатления',
      city: newDayCity,
    });

    const updatedMarkdown = `${draftMarkdown.trimEnd()}\n\n---\n\n${dayBlock}\n`;
    setDraftMarkdown(updatedMarkdown);
    setIsAddDayPopoverOpen(false);
    setViewMode('edit');

    const nextSections = parseMarkdownSections(updatedMarkdown);
    const matchingSection = nextSections.find((s) =>
      s.title.toLowerCase().includes(`день ${newDayNumber}`)
    );
    if (matchingSection) {
      setSelectedSectionIndex(matchingSection.index);
    }

    showToast(`Добавлен День ${newDayNumber}`);
  };

  /**
   * Inserts or wraps Markdown snippet at the current cursor position in the textarea
   * WITHOUT jumping or resetting scroll position to the top of the editor.
   */
  const applyToolbarAction = useCallback(
    (
      action: ToolbarAction,
      overrides?: { start: number; end: number; scrollTop: number } | null
    ) => {
      vibrate(6);

      const textarea = textareaRef.current;
      if (!textarea) {
        setViewMode('edit');
        return;
      }

      const savedScrollTop = overrides ? overrides.scrollTop : textarea.scrollTop;
      let start = overrides ? overrides.start : (textarea.selectionStart ?? 0);
      let end = overrides ? overrides.end : (textarea.selectionEnd ?? 0);

      // Если пользователь проскроллил путеводитель вниз, но ещё не ставил курсор в текст
      // (поэтому браузер держит selectionStart === 0 в начале документа),
      // привязываем точку вставки к видимому окну, чтобы вставка не уводила скролл наверх.
      if (start === 0 && end === 0 && savedScrollTop > 48) {
        const visibleCharOffset = findCharIndexAtPixelY(savedScrollTop + 56);
        const nextNewline = editorText.indexOf('\n', visibleCharOffset);
        const anchoredOffset = nextNewline !== -1 ? nextNewline : visibleCharOffset;
        start = anchoredOffset;
        end = anchoredOffset;
      }

      const selected = editorText.slice(start, end);

      let replacement = '';
      let selectionOffsetStart = start;
      let selectionOffsetEnd = end;

      if (action.mode === 'wrap') {
        const inner = selected || action.placeholder || '';
        const suffix = action.suffix ?? '';
        replacement = `${action.prefix}${inner}${suffix}`;
        selectionOffsetStart = start + action.prefix.length;
        selectionOffsetEnd = selectionOffsetStart + inner.length;
      } else if (action.mode === 'line') {
        const needLeadingNewline = start > 0 && editorText[start - 1] !== '\n';
        const lead = needLeadingNewline ? '\n' : '';
        const inner = selected || action.placeholder || '';
        replacement = `${lead}${action.prefix}${inner}`;
        selectionOffsetStart = start + lead.length + action.prefix.length;
        selectionOffsetEnd = selectionOffsetStart + inner.length;
      } else {
        const needLeadingNewline = start > 0 && editorText[start - 1] !== '\n';
        const needDoubleNewline = start > 1 && editorText.slice(start - 2, start) !== '\n\n';
        const lead = start === 0 ? '' : needLeadingNewline ? '\n\n' : needDoubleNewline ? '\n' : '';
        const trail = end < editorText.length && editorText[end] !== '\n' ? '\n\n' : '\n';
        const inner = selected || action.placeholder || '';
        replacement = `${lead}${action.prefix}${inner}${trail}`;
        selectionOffsetStart = start + lead.length + action.prefix.length;
        selectionOffsetEnd = selectionOffsetStart + inner.length;
      }

      const nextText = editorText.slice(0, start) + replacement + editorText.slice(end);

      editorSelectionStartRef.current = selectionOffsetStart;
      editorAnchorCharOffsetRef.current = selectionOffsetStart;
      hasCapturedScrollRef.current = true;

      pendingEditorRestoreRef.current = {
        scrollTop: savedScrollTop,
        selectionStart: selectionOffsetStart,
        selectionEnd: selectionOffsetEnd,
      };

      handleEditorTextChange(nextText);
    },
    [editorText, handleEditorTextChange, findCharIndexAtPixelY]
  );

  const handleSelectInsertAction = useCallback(
    (action: ToolbarAction) => {
      applyToolbarAction(action, insertMenuSelectionRef.current);
      setIsInsertMenuOpen(false);
      insertMenuSelectionRef.current = null;
      textareaRef.current?.focus({ preventScroll: true });
    },
    [applyToolbarAction]
  );

  const handleSmartPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const htmlData = e.clipboardData?.getData('text/html');
    const plainData = e.clipboardData?.getData('text/plain');
    if (!htmlData || !/<(?:h[1-6]|table|ul|ol|blockquote)/i.test(htmlData)) return;

    const ta = textareaRef.current;
    if (!ta) return;

    e.preventDefault();
    const converted = convertClipboardToMarkdown(htmlData, plainData);
    if (!converted.markdown) return;

    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? 0;
    const savedScroll = ta.scrollTop;
    const nextText = editorText.slice(0, start) + converted.markdown + editorText.slice(end);
    const caret = start + converted.markdown.length;

    editorSelectionStartRef.current = caret;
    editorAnchorCharOffsetRef.current = caret;
    hasCapturedScrollRef.current = true;
    pendingEditorRestoreRef.current = {
      scrollTop: savedScroll,
      selectionStart: caret,
      selectionEnd: caret,
    };
    handleEditorTextChange(nextText);
    showToast('Таблицы и разметка распознаны из буфера обмена');
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && (e.key.toLowerCase() === 'b' || e.key.toLowerCase() === 'i')) {
      e.preventDefault();
      const action = MARKDOWN_TOOLBAR_ACTIONS.find(
        (a) => a.id === (e.key.toLowerCase() === 'b' ? 'bold' : 'italic')
      );
      if (action) applyToolbarAction(action);
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !isMod && !e.altKey) {
      e.preventDefault();
      const ta = textareaRef.current;
      if (!ta) return;
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? 0;
      const savedScroll = ta.scrollTop;
      const nextText = editorText.slice(0, start) + '  ' + editorText.slice(end);
      const caret = start + 2;
      editorSelectionStartRef.current = caret;
      editorAnchorCharOffsetRef.current = caret;
      hasCapturedScrollRef.current = true;
      pendingEditorRestoreRef.current = {
        scrollTop: savedScroll,
        selectionStart: caret,
        selectionEnd: caret,
      };
      handleEditorTextChange(nextText);
    }
  };

  const handleSave = useCallback(async () => {
    if (!tripCode || isSaving) return;
    const trimmed = draftMarkdown.trim();
    if (!trimmed) {
      showToast('Текст путеводителя не может быть пустым');
      return;
    }

    setIsSaving(true);
    vibrate(12);
    try {
      await updateGuideContent(tripCode, draftMarkdown);
      await setCachedGuide(tripCode, draftMarkdown);
      setCachedOfflineReady(tripCode, true);
      invalidateTripInfo(tripCode);
      const info = extractTripInfo(draftMarkdown);
      cacheTripInfo(tripCode, info);

      if (info?.title) {
        const currentTrip = libraryTrips.find((t) => t.tripCode === tripCode);
        if (currentTrip && currentTrip.meta.title !== info.title) {
          await updateTripMeta(tripCode, { title: info.title });
        }
      }

      setOriginalMarkdown(draftMarkdown);
      if (tripCode === currentActiveTripCode) {
        triggerGuideRefresh();
      }
      onSaved?.(draftMarkdown);
      showToast('Путеводитель сохранён и обновлён');
      onClose();
    } catch (err) {
      console.error('Failed to save guide content:', err);
      showToast('Не удалось сохранить изменения путеводителя');
    } finally {
      setIsSaving(false);
    }
  }, [
    tripCode,
    isSaving,
    draftMarkdown,
    updateGuideContent,
    libraryTrips,
    updateTripMeta,
    currentActiveTripCode,
    triggerGuideRefresh,
    onSaved,
    onClose,
  ]);

  // Keyboard shortcuts inside editor (Esc to close Insert / Add Day menu, Ctrl/Cmd + S to save, Ctrl/Cmd + F to search)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (isInsertMenuOpen || isAddDayPopoverOpen)) {
        e.preventDefault();
        e.stopPropagation();
        vibrate(6);
        setIsInsertMenuOpen(false);
        setIsAddDayPopoverOpen(false);
        requestAnimationFrame(() => {
          textareaRef.current?.focus({ preventScroll: true });
        });
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (viewMode !== 'edit') {
          handleViewModeChange('edit');
        }
        setIsSearchOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isInsertMenuOpen, isAddDayPopoverOpen, handleSave, viewMode, handleViewModeChange]);

  const handleResetChanges = () => {
    if (!hasUnsavedChanges) return;
    vibrate(10);
    setDraftMarkdown(originalMarkdown);
    setSelectedSectionIndex('all');
    showToast('Несохранённые изменения сброшены');
  };

  // Rendered React preview nodes with inline SVG flag badges and interactive ScrollableTable
  const renderedPreviewNodes = useMemo(() => {
    if (viewMode !== 'preview' && !isExpanded) return null;
    try {
      const rawHtml = marked.parse(editorText || '*Раздел пока пуст*', { async: false }) as string;
      const sanitizedHtml = DOMPurify.sanitize(rawHtml);
      const withFlags = formatFlagsInHtml(sanitizedHtml);
      const parserOptions: HTMLReactParserOptions = {
        replace: (domNode) => {
          if (domNode instanceof Element && domNode.name === 'table') {
            return (
              <ScrollableTable>
                {domToReact(domNode.children as Parameters<typeof domToReact>[0], parserOptions)}
              </ScrollableTable>
            );
          }
          return undefined;
        },
      };
      return parse(withFlags, parserOptions);
    } catch {
      return <p>Ошибка предпросмотра разметки</p>;
    }
  }, [editorText, viewMode, isExpanded]);

  const lineCount = useMemo(() => {
    if (!editorText) return 1;
    return editorText.split('\n').length;
  }, [editorText]);

  const wordCount = useMemo(() => {
    const trimmed = editorText.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }, [editorText]);

  const handleDesktopModeChange = useCallback(
    (nextDesktopMode: ExpandedDesktopMode) => {
      if (nextDesktopMode === desktopMode) return;
      vibrate(6);
      setIsInsertMenuOpen(false);
      if (nextDesktopMode === 'preview') {
        captureEditorAnchorBeforePreview();
        setViewMode('preview');
      } else if (nextDesktopMode === 'edit') {
        if (desktopMode === 'preview') {
          capturePreviewAnchorBeforeEdit();
        }
        setViewMode('edit');
      } else {
        // Entering 'split' mode
        setViewMode('edit');
        requestAnimationFrame(() => {
          updateEditorHeadingTops();
          syncSplitPreviewFromEditor();
        });
      }
      setDesktopMode(nextDesktopMode);
    },
    [
      desktopMode,
      captureEditorAnchorBeforePreview,
      capturePreviewAnchorBeforeEdit,
      updateEditorHeadingTops,
      syncSplitPreviewFromEditor,
    ]
  );

  // iOS Split-View Resizer Handlers (Mouse + Touch via Pointer Events) with safe min/max width bounds
  const handleSplitDividerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      splitDragActiveRef.current = true;
      setIsDraggingSplit(true);
      vibrate(6);
    },
    []
  );

  const handleSplitDividerPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!splitDragActiveRef.current) return;
      const container = splitWorkspaceRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;

      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;

      // Guarantee minimum 365px (or 38%) for the MD Editor so the toolbar never breaks,
      // and minimum 340px (or 36%) for the Preview pane so headings never wrap per-letter.
      const minEditorPct = Math.max(38, Math.min(48, (365 / rect.width) * 100));
      const maxEditorPct = Math.min(64, Math.max(52, ((rect.width - 340) / rect.width) * 100));

      let clamped = Math.max(minEditorPct, Math.min(maxEditorPct, rawPct));
      // Soft magnetic snap to 40%, 50%, 60%
      if (Math.abs(clamped - 40) <= 1.2) clamped = 40;
      else if (Math.abs(clamped - 50) <= 1.2) clamped = 50;
      else if (Math.abs(clamped - 60) <= 1.2) clamped = 60;

      setEditorSplitPct(Math.round(clamped));
    },
    []
  );

  const handleSplitDividerPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!splitDragActiveRef.current) return;
      splitDragActiveRef.current = false;
      setIsDraggingSplit(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      requestAnimationFrame(() => {
        updateEditorHeadingTops();
        syncSplitPreviewFromEditor();
      });
    },
    [updateEditorHeadingTops, syncSplitPreviewFromEditor]
  );

  const handleRequestClose = useCallback(() => {
    if (isSaving) return;
    if (hasUnsavedChanges) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  }, [isSaving, hasUnsavedChanges, onClose]);

  // Clean Single-Row Modal Footer: ONLY action buttons (status bar moved into the editor frame)
  const footerNode = (
    <div className="w-full flex items-center justify-end overflow-hidden">
      <AnimatePresence initial={false}>
        {hasUnsavedChanges && (
          <motion.div
            key="reset-unsaved-btn"
            {...inlineActionLeft}
            className="overflow-hidden shrink-0 flex items-center"
          >
            <div className="pr-2.5 shrink-0 flex items-center">
              <button
                type="button"
                onClick={handleResetChanges}
                disabled={isSaving}
                className="h-[42px] w-[42px] sm:w-auto sm:px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--border-hover)] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                title="Отменить несохранённые правки"
                aria-label="Отменить несохранённые правки"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Сбросить</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-2.5 flex-1 sm:flex-initial justify-end">
        <button
          type="button"
          onClick={handleRequestClose}
          disabled={isSaving}
          className="h-[42px] px-4 sm:px-5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-color)] text-sm font-semibold text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer flex-1 sm:flex-initial"
        >
          Закрыть
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={isSaving || !hasUnsavedChanges}
          className="h-[42px] px-4 sm:px-5 rounded-xl bg-[var(--accent-color)] text-white text-sm font-semibold shadow-sm hover:opacity-95 active:opacity-90 transition-all disabled:opacity-45 disabled:pointer-events-none flex items-center justify-center gap-2 cursor-pointer flex-1 sm:flex-initial"
        >
          <Save className="w-4 h-4 shrink-0" />
          <span>{isSaving ? 'Сохранение…' : 'Сохранить'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleRequestClose}
        preventBackdropClose={isSaving}
        title={activeSection ? `Раздел: ${activeSection.title}` : 'Редактор путеводителя'}
        subtitle={
          activeSection
            ? 'Быстрое редактирование выбранного блока с синхронизацией в облако'
            : 'Редактирование структуры, маршрута, таблиц и разделов (Ctrl+S — сохранить)'
        }
        subtitleClassName="hidden sm:block"
        icon={<FileEdit className="w-5 h-5" />}
        showHandle={!isExpanded}
        maxWidth={isExpanded ? '5xl' : '3xl'}
        className={`${
          isExpanded
            ? '!h-[100dvh] !max-h-[100dvh] !rounded-none !border-t-0 sm:!h-[88vh] sm:!max-h-[88vh] sm:!rounded-[2rem] sm:!border'
            : '!h-[86dvh] !max-h-[86dvh] sm:!h-[80vh] sm:!max-h-[80vh]'
        } transition-[max-width,height,max-height,border-radius] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
        bodyClassName="flex flex-col !overflow-hidden !px-3.5 !py-2.5 sm:!px-6 sm:!py-3.5"
        headerActions={
          <button
            type="button"
            onClick={() => {
              vibrate(8);
              setIsExpanded((v) => !v);
            }}
            className="p-1.5 sm:p-2 hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-xl transition-colors active:scale-90 cursor-pointer shrink-0 border-none bg-transparent inline-flex items-center justify-center"
            title={isExpanded ? 'Компактный размер окна' : 'Широкий / Полноэкранный режим'}
            aria-label={isExpanded ? 'Компактный размер окна' : 'Широкий / Полноэкранный режим'}
            aria-expanded={isExpanded}
          >
            {isExpanded ? (
              <Minimize2 className="w-4 h-4 text-[var(--accent-color)]" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        }
        footer={footerNode}
      >
        <div className="flex flex-col flex-1 min-h-0 min-w-0">
          <div className="shrink-0 mb-2">
            <div className="min-h-0">
            <div className="flex flex-col gap-1.5 sm:gap-2">
              {/* Row 1 (Mobile) / Unified Row (sm+):
                  - Mobile (<640px): Section selector (34px) + ultra-compact second row (26px) for "+ День" and "Текст | Превью" (half height to maximize editor space).
                  - Tablet/PC (sm+ >=640px): All controls aligned on one row with identical height (38px) and font size (text-xs font-semibold). */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2">
                {/* Section Jump Dropdown + Reorder Buttons */}
                <div className="flex items-center flex-1 min-w-0">
                  <div ref={sectionDropdownRef} className="relative flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSectionMenuOpen((prev) => !prev);
                        setIsAddDayPopoverOpen(false);
                        setIsInsertMenuOpen(false);
                      }}
                      className="w-full h-[34px] sm:h-[38px] px-3 sm:px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] hover:border-[var(--border-hover)] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer box-border"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {selectedSectionIndex === 'all' || !activeSection ? (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[var(--accent-color)]/15 text-[var(--accent-color)] shrink-0">
                            Все
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[var(--accent-color)] text-white shrink-0">
                            H{activeSection.level}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-[var(--text-color)] truncate">
                          {selectedSectionIndex === 'all' || !activeSection
                            ? `Весь путеводитель (${outlineSections.length} разд.)`
                            : activeSection.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AnimatePresence initial={false}>
                          {selectedSectionIndex !== 'all' && (
                            <motion.span
                              key="clear-selected-section"
                              {...inputClearBtn}
                              role="button"
                              tabIndex={0}
                              title="Вернуться ко всему путеводителю"
                              aria-label="Вернуться ко всему путеводителю"
                              onClick={(e) => {
                                e.stopPropagation();
                                vibrate(6);
                                setSelectedSectionIndex('all');
                                setIsSectionMenuOpen(false);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  vibrate(6);
                                  setSelectedSectionIndex('all');
                                  setIsSectionMenuOpen(false);
                                }
                              }}
                              className="inline-flex items-center justify-center w-7 h-7 p-1 -m-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </motion.span>
                          )}
                        </AnimatePresence>
                        <ChevronDown
                          className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                            isSectionMenuOpen ? 'rotate-180 text-[var(--accent-color)]' : ''
                          }`}
                        />
                      </div>
                    </button>

                    <AnimatePresence>
                      {isSectionMenuOpen && (
                        <motion.div
                          {...selectList}
                          className="absolute left-0 right-0 top-[calc(100%+0.375rem)] z-50 max-h-64 overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] shadow-2xl p-1.5 overscroll-contain"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSectionIndex('all');
                              setIsSectionMenuOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              selectedSectionIndex === 'all'
                                ? 'bg-[var(--accent-color)]/12 text-[var(--accent-color)]'
                                : 'text-[var(--text-color)] hover:bg-[var(--highlight-bg)]'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Layers className="w-3.5 h-3.5 shrink-0 opacity-75" />
                              <span>Весь путеводитель целиком</span>
                            </span>
                            <span className="text-[11px] font-mono opacity-75 shrink-0">
                              {outlineSections.length} разд.
                            </span>
                          </button>

                          {outlineSections.length > 0 && (
                            <div className="my-1 border-t border-[var(--border-color)]" />
                          )}

                          {outlineSections.map((sec) => {
                            const isSelected = selectedSectionIndex === sec.index;
                            return (
                              <button
                                key={`${sec.index}-${sec.startLine}`}
                                type="button"
                                onClick={() => {
                                  setSelectedSectionIndex(sec.index);
                                  setIsSectionMenuOpen(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-[var(--accent-color)]/12 text-[var(--accent-color)] font-semibold'
                                    : 'text-[var(--text-color)] hover:bg-[var(--highlight-bg)] font-medium'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[var(--highlight-bg)] text-[var(--text-muted)] shrink-0">
                                    H{sec.level}
                                  </span>
                                  <span className="truncate">{sec.title}</span>
                                </div>
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Move Active Section Up / Down */}
                  <AnimatePresence initial={false}>
                    {selectedSectionIndex !== 'all' && activeSection && activeSection.index > 0 && (
                      <motion.div
                        key="section-reorder-actions"
                        {...inlineActionRight}
                        className="overflow-hidden flex items-center shrink-0"
                      >
                        <div className="pl-1.5 flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveActiveSection('up')}
                            disabled={!canMoveUp}
                            title="Переместить текущий раздел выше по путеводителю"
                            className="h-[34px] sm:h-[38px] w-[34px] sm:w-[38px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] hover:border-[var(--border-hover)] text-[var(--text-muted)] hover:text-[var(--text-color)] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors cursor-pointer box-border shrink-0"
                          >
                            <MoveUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveActiveSection('down')}
                            disabled={!canMoveDown}
                            title="Переместить текущий раздел ниже по путеводителю"
                            className="h-[34px] sm:h-[38px] w-[34px] sm:w-[38px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] hover:border-[var(--border-hover)] text-[var(--text-muted)] hover:text-[var(--text-color)] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors cursor-pointer box-border shrink-0"
                          >
                            <MoveDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Right Controls:
                    - On mobile (<640px): Compact 26px height (half height) for "+ День" and "Текст | Превью".
                    - On PC/tablet (sm+ >=640px): 38px height and text-xs font-semibold matching the section selector. */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <div ref={addDayPopoverRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={handleOpenAddDayPopover}
                      className="h-[26px] sm:h-[38px] px-2.5 sm:px-3.5 rounded-lg sm:rounded-xl border border-[var(--accent-color)]/35 bg-[var(--accent-color)]/10 hover:bg-[var(--accent-color)]/15 text-[var(--accent-color)] text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer box-border whitespace-nowrap"
                      title="Быстро добавить новый день по шаблону"
                    >
                      <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                      <span>День</span>
                    </button>

                    {/* sm+ (≥640px): Anchored Desktop/Tablet Popover */}
                    <AnimatePresence>
                      {isAddDayPopoverOpen && (
                        <motion.form
                          {...popoverTop}
                          onSubmit={handleInsertNewDay}
                          className="hidden sm:flex absolute right-0 top-[calc(100%+0.5rem)] z-50 w-80 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] shadow-2xl p-4 flex-col gap-3 isolate antialiased"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-color)] flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span>Новый день маршрута</span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--highlight-bg)] text-[var(--text-muted)]">
                                Шаблон H2
                              </span>
                              <button
                                type="button"
                                onClick={() => setIsAddDayPopoverOpen(false)}
                                className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer"
                                title="Закрыть (Esc)"
                                aria-label="Закрыть форму нового дня"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                Номер дня
                              </label>
                              <div className="w-full h-[42px] p-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] focus-within:border-[var(--accent-color)] transition-colors flex items-center justify-between gap-1 box-border">
                                <button
                                  type="button"
                                  disabled={newDayNumber <= 1}
                                  onClick={() => {
                                    vibrate(6);
                                    setNewDayNumber((n) => Math.max(1, n - 1));
                                  }}
                                  aria-label="Уменьшить номер дня"
                                  className="w-8 h-8 rounded-lg border border-[var(--border-color)]/70 bg-[var(--surface-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  maxLength={2}
                                  value={newDayNumber}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => {
                                    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                                    if (digits) {
                                      setNewDayNumber(Math.min(99, Math.max(1, parseInt(digits, 10))));
                                    }
                                  }}
                                  className="min-w-0 flex-1 h-full bg-transparent text-center font-mono text-sm font-bold text-[var(--text-color)] focus:outline-none tabular-nums"
                                />
                                <button
                                  type="button"
                                  disabled={newDayNumber >= 99}
                                  onClick={() => {
                                    vibrate(6);
                                    setNewDayNumber((n) => Math.min(99, n + 1));
                                  }}
                                  aria-label="Увеличить номер дня"
                                  className="w-8 h-8 rounded-lg border border-[var(--border-color)]/70 bg-[var(--surface-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                Дата (опц.)
                              </label>
                              <input
                                type="text"
                                placeholder="15 мая, пт"
                                value={newDayDateLabel}
                                onChange={(e) => setNewDayDateLabel(e.target.value)}
                                className="w-full h-[42px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              Заголовок / тема дня
                            </label>
                            <input
                              type="text"
                              placeholder="Старый город и смотровая"
                              value={newDayTitle}
                              onChange={(e) => setNewDayTitle(e.target.value)}
                              autoFocus
                              className="w-full h-[42px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              Город / База (опц.)
                            </label>
                            <input
                              type="text"
                              placeholder="Например: Чэнду"
                              value={newDayCity}
                              onChange={(e) => setNewDayCity(e.target.value)}
                              className="w-full h-[42px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                            />
                          </div>

                          <button
                            type="submit"
                            className="h-[42px] w-full rounded-xl bg-[var(--accent-color)] text-white text-sm font-semibold hover:opacity-95 transition-opacity flex items-center justify-center gap-1.5 cursor-pointer mt-1"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Вставить День {newDayNumber}</span>
                          </button>
                        </motion.form>
                      )}
                    </AnimatePresence>

                    {/* <640px: Grounded Mobile Bottom Sheet (no forced autoFocus viewport jump!) */}
                    <AnimatePresence>
                      {isAddDayPopoverOpen && (
                        <div className="sm:hidden fixed inset-0 z-[70] flex flex-col justify-end">
                          <motion.div
                            {...backdropFade}
                            onClick={() => {
                              vibrate(6);
                              setIsAddDayPopoverOpen(false);
                            }}
                            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
                          />
                          <motion.form
                            {...modalPanel}
                            onSubmit={handleInsertNewDay}
                            className="relative z-10 w-full rounded-t-[1.5rem] bg-[var(--surface-color)] border-t border-[var(--border-color)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl flex flex-col gap-3 isolate antialiased"
                          >
                            <div className="w-9 h-1 rounded-full bg-[var(--border-color)] mx-auto -mt-1 mb-0.5" />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-color)] flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                <span>Новый день маршрута</span>
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--highlight-bg)] text-[var(--text-muted)]">
                                  Шаблон H2
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    vibrate(6);
                                    setIsAddDayPopoverOpen(false);
                                  }}
                                  aria-label="Закрыть шторку добавления дня"
                                  className="w-7 h-7 rounded-lg bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                  Номер дня
                                </label>
                                <div className="w-full h-[42px] p-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] focus-within:border-[var(--accent-color)] transition-colors flex items-center justify-between gap-1 box-border">
                                  <button
                                    type="button"
                                    disabled={newDayNumber <= 1}
                                    onClick={() => {
                                      vibrate(6);
                                      setNewDayNumber((n) => Math.max(1, n - 1));
                                    }}
                                    aria-label="Уменьшить номер дня"
                                    className="w-8 h-8 rounded-lg border border-[var(--border-color)]/70 bg-[var(--surface-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    maxLength={2}
                                    value={newDayNumber}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => {
                                      const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                                      if (digits) {
                                        setNewDayNumber(Math.min(99, Math.max(1, parseInt(digits, 10))));
                                      }
                                    }}
                                    className="min-w-0 flex-1 h-full bg-transparent text-center font-mono text-sm font-bold text-[var(--text-color)] focus:outline-none tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    disabled={newDayNumber >= 99}
                                    onClick={() => {
                                      vibrate(6);
                                      setNewDayNumber((n) => Math.min(99, n + 1));
                                    }}
                                    aria-label="Увеличить номер дня"
                                    className="w-8 h-8 rounded-lg border border-[var(--border-color)]/70 bg-[var(--surface-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                  Дата (опц.)
                                </label>
                                <input
                                  type="text"
                                  placeholder="15 мая, пт"
                                  value={newDayDateLabel}
                                  onChange={(e) => setNewDayDateLabel(e.target.value)}
                                  className="w-full h-[42px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                Заголовок / тема дня
                              </label>
                              <input
                                type="text"
                                placeholder="Старый город и смотровая"
                                value={newDayTitle}
                                onChange={(e) => setNewDayTitle(e.target.value)}
                                className="w-full h-[42px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                Город / База (опц.)
                              </label>
                              <input
                                type="text"
                                placeholder="Например: Чэнду"
                                value={newDayCity}
                                onChange={(e) => setNewDayCity(e.target.value)}
                                className="w-full h-[42px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                              />
                            </div>

                            <button
                              type="submit"
                              className="h-[42px] w-full rounded-xl bg-[var(--accent-color)] text-white text-sm font-semibold hover:opacity-95 transition-opacity flex items-center justify-center gap-1.5 cursor-pointer mt-0.5"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Вставить День {newDayNumber}</span>
                            </button>
                          </motion.form>
                        </div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Single Unified Mode Switcher (No duplicate ratio tabs!):
                      - On lg+ when isExpanded: 'Сплит' | 'Текст' | 'Превью'
                      - On <1024px or when !isExpanded: 'Текст' | 'Превью' */}
                  {isExpanded && (
                    <motion.div
                      key="expanded-desktop-mode-tabs"
                      {...panelSectionFade}
                      className="hidden lg:flex items-center shrink-0"
                    >
                      <SegmentedTabs
                        options={EXPANDED_DESKTOP_MODE_OPTIONS}
                        value={desktopMode}
                        onChange={handleDesktopModeChange}
                        size="sm"
                        fullWidth={false}
                        className="h-[38px] !p-1 !rounded-xl box-border"
                        buttonClassName="!py-0 !px-3 !text-xs !rounded-lg"
                      />
                    </motion.div>
                  )}

                  <SegmentedTabs
                    options={VIEW_MODE_OPTIONS}
                    value={viewMode}
                    onChange={handleViewModeChange}
                    size="sm"
                    fullWidth={false}
                    className={`flex-1 sm:flex-initial h-[26px] sm:h-[38px] !p-0.5 sm:!p-1 !rounded-lg sm:!rounded-xl box-border ${
                      isExpanded ? 'lg:hidden' : ''
                    }`}
                    buttonClassName="!py-0 !px-2.5 sm:!px-3.5 !text-[11px] sm:!text-xs !rounded-md sm:!rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Hidden offscreen measurement container for dynamic toolbar overflow calculation (Thin Outline preset) */}
        <div
          ref={secondaryMeasureContainerRef}
          aria-hidden="true"
          className="pointer-events-none invisible fixed -left-[9999px] top-0 flex items-center gap-1"
        >
          {SECONDARY_ACTIONS.map((item) => (
            <span
              key={`measure-${item.id}`}
              data-measure-secondary={item.id}
              className="h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </span>
          ))}
          <span
            data-measure-trigger="true"
            className="h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Вставить</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          </span>
        </div>

        {/* Editor & Preview Workspace — Flexes to fill all remaining height (min-w-0 prevents child toolbar items from propping columns open) */}
        <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
          {isLoadingContent ? (
            <div className="flex-1 min-h-[240px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-color)] flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-color)]" />
              <span>Загрузка текста путеводителя…</span>
            </div>
          ) : (
            <div
              ref={splitWorkspaceRef}
              className={`flex-1 min-h-0 min-w-0 flex flex-col ${
                isExpanded && desktopMode === 'split' ? 'lg:flex-row lg:items-stretch' : ''
              }`}
            >
              {/* PANE 1: Markdown Text Editor (enforces lg:min-w-[365px] in Split-View so toolbar never clips) */}
              <div
                ref={editorPaneRef}
                style={
                  isExpanded && desktopMode === 'split'
                    ? ({ '--editor-split-w': `${editorSplitPct}%` } as React.CSSProperties)
                    : undefined
                }
                className={`min-h-0 min-w-0 flex-1 flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-color)] focus-within:border-[var(--accent-color)] transition-colors ${
                  isExpanded && desktopMode === 'split'
                    ? 'lg:flex-none lg:w-[var(--editor-split-w)] lg:min-w-[365px]'
                    : ''
                } ${
                  viewMode === 'preview'
                    ? isExpanded
                      ? desktopMode === 'preview'
                        ? 'hidden'
                        : 'hidden lg:flex'
                      : 'hidden'
                    : isExpanded && desktopMode === 'preview'
                    ? 'flex lg:hidden'
                    : 'flex'
                }`}
              >
                {/* Adaptive Single-Row Toolbar — Thin Outline («Тонкий контур») style, strictly h-[42px] box-border */}
                <div
                  ref={toolbarRowRef}
                  className="relative z-20 h-[42px] box-border flex items-center justify-between gap-1 px-2.5 border-b border-[var(--border-color)] bg-[var(--surface-color)] rounded-t-[calc(1rem-1px)] shrink-0 min-w-0"
                >
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    {/* Primary Formatting Actions (H2, H3 | B, I | List) */}
                    <div
                      ref={primaryToolbarGroupRef}
                      className="flex items-center gap-0.5 sm:gap-1 shrink-0"
                    >
                      {PRIMARY_ACTIONS.map((action, idx) => (
                        <React.Fragment key={action.id}>
                          {(idx === 2 || idx === 4) && (
                            <div
                              aria-hidden="true"
                              className="w-px h-3.5 bg-[var(--border-color)] mx-0.5 shrink-0"
                            />
                          )}
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => applyToolbarAction(action)}
                            title={action.title}
                            aria-label={action.title}
                            className="h-7 w-7 rounded-lg border border-[var(--border-color)]/75 bg-[var(--bg-color)]/60 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--border-hover)] hover:bg-[var(--highlight-bg)] active:opacity-80 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {action.icon}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>

                    <div
                      aria-hidden="true"
                      className="w-px h-4 bg-[var(--border-color)] mx-0.5 shrink-0"
                    />

                    {/* Inline Secondary Actions that fit in the current row width (Thin Outline style) */}
                    {inlineSecondaryActions.length > 0 && (
                      <div className="flex items-center gap-1 shrink-0">
                        {inlineSecondaryActions.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => applyToolbarAction(item)}
                            title={`${item.label} — ${item.title}`}
                            aria-label={item.label}
                            className="h-7 px-2 rounded-lg border border-[var(--border-color)]/75 bg-[var(--bg-color)]/60 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--border-hover)] hover:bg-[var(--highlight-bg)] active:opacity-80 transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                          >
                            {item.icon}
                            <span>{item.shortLabel}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* «＋ Вставить ▾» Menu Trigger (shown whenever 1+ secondary tools overflow) */}
                    {overflowSecondaryActions.length > 0 && (
                      <div ref={insertMenuRef} className="relative shrink-0">
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            vibrate(6);
                            if (!isInsertMenuOpen) {
                              const ta = textareaRef.current;
                              insertMenuSelectionRef.current = {
                                start: ta?.selectionStart ?? 0,
                                end: ta?.selectionEnd ?? 0,
                                scrollTop: ta?.scrollTop ?? 0,
                              };
                              setIsSectionMenuOpen(false);
                              setIsAddDayPopoverOpen(false);
                            }
                            setIsInsertMenuOpen((prev) => !prev);
                          }}
                          title="Вставить блок или шаблон разметки"
                          aria-expanded={isInsertMenuOpen}
                          className={`h-7 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                            isInsertMenuOpen
                              ? 'border-[var(--accent-color)]/45 bg-[var(--accent-color)]/15 text-[var(--accent-color)]'
                              : 'border-[var(--border-color)]/75 bg-[var(--bg-color)]/60 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--border-hover)] hover:bg-[var(--highlight-bg)]'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                          <span>
                            {visibleSecondaryCount > 0
                              ? `Ещё (${overflowSecondaryActions.length})`
                              : 'Вставить'}
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 shrink-0 ${
                              isInsertMenuOpen
                                ? 'rotate-180 text-[var(--accent-color)]'
                                : 'text-[var(--text-muted)]'
                            }`}
                          />
                        </button>

                        {/* sm+ (≥640px): Compact 2-Column Opaque Dropdown with Tooltips (no bulky multi-line descriptions) */}
                        <AnimatePresence>
                          {isInsertMenuOpen && (
                            <motion.div
                              {...popoverTop}
                              className={`hidden sm:block absolute top-[calc(100%+0.375rem)] z-50 w-[264px] rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] shadow-2xl p-2 isolate antialiased ${
                                visibleSecondaryCount >= 2 ? 'right-0 left-auto' : 'left-0'
                              }`}
                            >
                              <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-[var(--border-color)]/60 mb-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                  Вставить блок ({overflowSecondaryActions.length})
                                </span>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    vibrate(6);
                                    setIsInsertMenuOpen(false);
                                    textareaRef.current?.focus({ preventScroll: true });
                                  }}
                                  className="w-5 h-5 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer"
                                  title="Закрыть меню (Esc)"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-1">
                                {overflowSecondaryActions.map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => handleSelectInsertAction(item)}
                                    title={`${item.label} — ${item.title}`}
                                    aria-label={`${item.label} — ${item.title}`}
                                    className="h-8 px-2 rounded-xl border border-[var(--border-color)]/75 bg-[var(--bg-color)]/60 hover:border-[var(--border-hover)] hover:bg-[var(--highlight-bg)] active:opacity-80 transition-colors text-left flex items-center gap-1.5 cursor-pointer min-w-0"
                                  >
                                    <div className="w-5 h-5 rounded-md bg-[var(--highlight-bg)] text-[var(--accent-color)] flex items-center justify-center shrink-0 [&>svg]:w-3 [&>svg]:h-3">
                                      {item.icon}
                                    </div>
                                    <span className="text-[11px] font-semibold text-[var(--text-color)] truncate leading-none">
                                      {item.shortLabel}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* <640px: Ultra-Compact Mobile 2-Column Sheet with Tooltips (no descriptive subtext clutter) */}
                        <AnimatePresence>
                          {isInsertMenuOpen && (
                            <div className="sm:hidden fixed inset-0 z-[70] flex flex-col justify-end">
                              <motion.div
                                {...backdropFade}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  vibrate(6);
                                  setIsInsertMenuOpen(false);
                                  textareaRef.current?.focus({ preventScroll: true });
                                }}
                                className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
                              />
                              <motion.div
                                {...modalPanel}
                                className="relative z-10 w-full rounded-t-[1.5rem] bg-[var(--surface-color)] border-t border-[var(--border-color)] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-2xl isolate antialiased"
                              >
                                <div className="w-9 h-1 rounded-full bg-[var(--border-color)] mx-auto mb-2" />
                                <div className="flex items-center justify-between mb-2 px-0.5">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                    Вставить блок в текст
                                  </span>
                                  <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                      vibrate(6);
                                      setIsInsertMenuOpen(false);
                                      textareaRef.current?.focus({ preventScroll: true });
                                    }}
                                    aria-label="Закрыть панель вставки"
                                    className="w-6 h-6 rounded-lg bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  {overflowSecondaryActions.map((item) => (
                                    <button
                                      key={item.id}
                                      type="button"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => handleSelectInsertAction(item)}
                                      title={`${item.label} — ${item.title}`}
                                      aria-label={`${item.label} — ${item.title}`}
                                      className="h-9 px-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] hover:bg-[var(--highlight-bg)] active:opacity-80 transition-colors text-left flex items-center gap-1.5 cursor-pointer min-w-0"
                                    >
                                      <div className="w-5 h-5 rounded-md bg-[var(--highlight-bg)] text-[var(--accent-color)] flex items-center justify-center shrink-0 [&>svg]:w-3 [&>svg]:h-3">
                                        {item.icon}
                                      </div>
                                      <span className="text-[11px] font-semibold text-[var(--text-color)] truncate leading-none">
                                        {item.shortLabel}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </motion.div>
                            </div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>

                  {/* Right Toolbar Zone: Search Toggle (auto-compacts to icon-only if pane width < 395px) */}
                  <div className="flex items-center gap-1 shrink-0 ml-auto">
                    <button
                      ref={searchToolbarBtnRef}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        vibrate(6);
                        setIsInsertMenuOpen(false);
                        setIsSearchOpen((prev) => {
                          const next = !prev;
                          if (next) {
                            requestAnimationFrame(() => searchInputRef.current?.focus());
                          }
                          return next;
                        });
                      }}
                      title="Поиск и замена по тексту (Ctrl+F)"
                      aria-label="Поиск и замена по тексту"
                      className={`h-7 ${
                        isToolbarCompactSearch ? 'w-7' : 'w-7 sm:w-auto sm:px-2.5'
                      } rounded-lg border text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                        isSearchOpen
                          ? 'border-[var(--accent-color)]/45 bg-[var(--accent-color)]/15 text-[var(--accent-color)]'
                          : 'border-[var(--border-color)]/75 bg-[var(--bg-color)]/60 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--border-hover)] hover:bg-[var(--highlight-bg)]'
                      }`}
                    >
                      <Search className="w-3.5 h-3.5 shrink-0" />
                      {!isToolbarCompactSearch && (
                        <span className="hidden sm:inline text-[11px]">Поиск</span>
                      )}
                    </button>
                  </div>
                </div>

                {/* Ultra-Compact Mobile-First Search & Replace Bar using signature AnimateHeight + panelSectionFade */}
                <AnimatePresence initial={false}>
                  {isSearchOpen && (
                    <motion.div
                      key="editor-search-bar"
                      {...panelSectionFade}
                      className="border-b border-[var(--border-color)] bg-[var(--highlight-bg)]/50 overflow-hidden shrink-0"
                    >
                      <AnimateHeight>
                        <div className="p-1.5 sm:p-2 flex flex-col gap-1.5">
                          {/* Row 1: Search Input + Prev/Next + Toggle Replace + Close */}
                          <div className="flex items-center gap-1 min-w-0">
                            <div className="relative flex-1 min-w-0">
                              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                ref={searchInputRef}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => {
                                  setSearchQuery(e.target.value);
                                  setActiveMatchIndex(0);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    focusSearchMatch(
                                      e.shiftKey
                                        ? safeActiveMatchIndex - 1
                                        : safeActiveMatchIndex + 1,
                                      true
                                    );
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setIsSearchOpen(false);
                                  }
                                }}
                                placeholder="Найти в тексте…"
                                className="w-full h-[34px] pl-8 pr-14 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-xs text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[var(--text-muted)] pointer-events-none tabular-nums">
                                {searchQuery.trim()
                                  ? searchMatches.length > 0
                                    ? `${safeActiveMatchIndex + 1}/${searchMatches.length}`
                                    : '0/0'
                                  : ''}
                              </span>
                            </div>

                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => focusSearchMatch(safeActiveMatchIndex - 1, true)}
                              disabled={searchMatches.length === 0}
                              title="Предыдущее совпадение (Shift+Enter)"
                              className="h-[34px] w-[32px] sm:w-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => focusSearchMatch(safeActiveMatchIndex + 1, true)}
                              disabled={searchMatches.length === 0}
                              title="Следующее совпадение (Enter)"
                              className="h-[34px] w-[32px] sm:w-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => setIsReplaceVisible((prev) => !prev)}
                              title="Замена текста"
                              className={`h-[34px] w-[32px] sm:w-auto sm:px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 cursor-pointer ${
                                isReplaceVisible
                                  ? 'border-[var(--accent-color)]/40 bg-[var(--accent-color)]/12 text-[var(--accent-color)]'
                                  : 'border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-muted)] hover:text-[var(--text-color)]'
                              }`}
                            >
                              <Replace className="w-3.5 h-3.5 shrink-0" />
                              <span className="hidden sm:inline text-[11px]">Замена</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsSearchOpen(false)}
                              title="Закрыть поиск (Esc)"
                              className="h-[34px] w-[32px] sm:w-[34px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Row 2: Replace Input + Replace One + Replace All */}
                          <AnimatePresence initial={false}>
                            {isReplaceVisible && (
                              <motion.div
                                key="replace-row"
                                {...panelSectionFade}
                                className="flex items-center gap-1 min-w-0"
                              >
                                <input
                                  type="text"
                                  value={replaceQuery}
                                  onChange={(e) => setReplaceQuery(e.target.value)}
                                  placeholder="Заменить на…"
                                  className="flex-1 min-w-0 h-[34px] px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] text-xs text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                                />
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={handleReplaceCurrentMatch}
                                  disabled={searchMatches.length === 0}
                                  className="h-[34px] px-2.5 sm:px-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-color)] hover:border-[var(--border-hover)] text-[11px] sm:text-xs font-semibold text-[var(--text-color)] disabled:opacity-40 disabled:pointer-events-none shrink-0 cursor-pointer"
                                >
                                  Заменить
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={handleReplaceAllMatches}
                                  disabled={searchMatches.length === 0}
                                  className="h-[34px] px-2.5 sm:px-3 rounded-xl bg-[var(--accent-color)] text-white text-[11px] sm:text-xs font-semibold hover:opacity-95 disabled:opacity-40 disabled:pointer-events-none shrink-0 cursor-pointer"
                                >
                                  Все ({searchMatches.length})
                                </button>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </AnimateHeight>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Editor Canvas: isolated z-10 overflow-hidden with opaque bg + antialiased so overlapping dropdowns never trigger compositor hinting switches */}
                <div className="relative z-10 w-full flex-1 min-h-0 overflow-hidden rounded-b-[calc(1rem-1px)] isolate bg-[var(--bg-color)] antialiased">
                  <div
                    ref={mirrorRef}
                    aria-hidden="true"
                    className="pointer-events-none invisible fixed -left-[9999px] top-0 px-4 py-3.5 font-mono text-[13px] sm:text-sm leading-relaxed whitespace-pre-wrap break-words antialiased"
                  />

                  <div
                    ref={backdropRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 w-full h-full px-4 py-3.5 font-mono text-[13px] sm:text-sm leading-relaxed text-transparent whitespace-pre-wrap break-words overflow-hidden select-none antialiased"
                  >
                    {highlightedBackdropNodes}
                  </div>

                  <textarea
                    ref={textareaRef}
                    value={editorText}
                    onChange={(e) => handleEditorTextChange(e.target.value)}
                    onPaste={handleSmartPaste}
                    onKeyDown={handleTextareaKeyDown}
                    onScroll={handleTextareaScroll}
                    onClick={updateTextareaCursorRef}
                    onKeyUp={updateTextareaCursorRef}
                    onSelect={updateTextareaCursorRef}
                    spellCheck={false}
                    placeholder="# Название поездки&#10;&#10;## День 1 — Прибытие и прогулка..."
                    className="relative z-10 w-full h-full px-4 py-3.5 bg-transparent font-mono text-[13px] sm:text-sm leading-relaxed text-[var(--text-color)] placeholder:text-[var(--text-muted)]/50 focus:outline-none resize-none overflow-y-auto overscroll-contain antialiased"
                  />
                </div>
              </div>

              {/* iOS-Style Split-View Draggable Divider (Mouse + Touch on lg+ when Split-View is active) */}
              {isExpanded && desktopMode === 'split' && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Изменить пропорцию окон Текст и Предпросмотр (перетащите мышью или пальцем, двойной клик — 40/60)"
                  title="Потяните для изменения ширины окон (как в iOS Split View). Двойной клик — сбросить к 40 / 60"
                  onPointerDown={handleSplitDividerPointerDown}
                  onPointerMove={handleSplitDividerPointerMove}
                  onPointerUp={handleSplitDividerPointerUp}
                  onPointerCancel={handleSplitDividerPointerUp}
                  onDoubleClick={() => {
                    vibrate(8);
                    setEditorSplitPct(40);
                  }}
                  className="hidden lg:flex w-3.5 shrink-0 items-center justify-center cursor-col-resize select-none touch-none group relative"
                >
                  <div
                    className={`w-1 rounded-full transition-all duration-150 ${
                      isDraggingSplit
                        ? 'h-14 bg-[var(--accent-color)] shadow-[0_0_10px_var(--accent-color)]'
                        : 'h-9 bg-[var(--border-color)] group-hover:h-12 group-hover:bg-[var(--accent-color)]/80'
                    }`}
                  />
                </div>
              )}

              {/* PANE 2: Live Rendered Preview (enforces lg:min-w-[330px] in Split-View) */}
              <div
                className={`min-h-0 min-w-0 flex-1 flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-color)] overflow-hidden ${
                  isExpanded && desktopMode === 'split' ? 'lg:min-w-[330px]' : ''
                } ${
                  viewMode === 'preview'
                    ? isExpanded
                      ? desktopMode === 'edit'
                        ? 'flex lg:hidden'
                        : 'flex'
                      : 'flex'
                    : isExpanded && (desktopMode === 'split' || desktopMode === 'preview')
                    ? 'hidden lg:flex'
                    : 'hidden'
                }`}
              >
                <div className="relative z-20 h-[42px] box-border flex items-center justify-between px-3.5 border-b border-[var(--border-color)] bg-[var(--surface-color)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] shrink-0">
                  <span className="flex items-center gap-1.5 truncate pr-2">
                    <Eye className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                    <span className="truncate">
                      Предпросмотр
                      {selectedSectionIndex !== 'all' && activeSection
                        ? ` · ${activeSection.title}`
                        : ''}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isExpanded && desktopMode === 'split' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            vibrate(6);
                            setEditorSplitPct((prev) => (prev <= 45 ? 60 : 40));
                          }}
                          title="Быстро переключить пропорцию окон (40 / 60 ↔ 60 / 40)"
                          className="hidden lg:inline-flex items-center gap-1 h-6 px-2 rounded-md border border-[var(--border-color)]/75 bg-[var(--bg-color)]/60 hover:border-[var(--border-hover)] text-[10px] font-mono font-semibold text-[var(--accent-color)] transition-colors cursor-pointer normal-case tabular-nums"
                        >
                          <span>
                            {editorSplitPct} / {100 - editorSplitPct}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDesktopModeChange('edit')}
                          title="Скрыть предпросмотр и развернуть текст на 100% ширины"
                          className="hidden lg:inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isExpanded && desktopMode === 'preview') {
                          handleDesktopModeChange('edit');
                        } else {
                          handleViewModeChange('edit');
                        }
                      }}
                      className={`text-[var(--accent-color)] hover:underline cursor-pointer normal-case font-semibold text-xs shrink-0 ${
                        isExpanded && desktopMode === 'split' ? 'lg:hidden' : ''
                      }`}
                    >
                      К тексту
                    </button>
                  </div>
                </div>
                <div
                  ref={(el) => {
                    if (viewMode === 'preview' || (isExpanded && desktopMode === 'preview')) {
                      previewRef.current = el;
                    }
                    splitPreviewRef.current = el;
                  }}
                  onScroll={handlePreviewScroll}
                  className="relative z-10 w-full flex-1 min-h-0 px-4 sm:px-5 py-4 overflow-y-auto overflow-x-hidden overscroll-contain markdown-body text-sm leading-relaxed break-words"
                >
                  {renderedPreviewNodes}
                </div>
              </div>
            </div>
          )}

          {/* Compact Unwrapped Status Line (locked h-[18px] so switching between 14px Check icon and 6px dot never shifts the editor border) */}
          <div className="mt-1.5 px-0.5 h-[18px] flex items-center justify-between gap-2 text-[11px] leading-none text-[var(--text-muted)] shrink-0 select-none overflow-hidden box-border">
            <span className="font-mono tabular-nums leading-none shrink-0">
              {lineCount} стр. · {wordCount} сл.
            </span>

            <AnimatePresence mode="wait" initial={false}>
              {hasUnsavedChanges ? (
                <motion.span
                  key="status-unsaved"
                  {...statusFlip}
                  className="h-[18px] inline-flex items-center gap-1.5 text-amber-500 font-semibold leading-none min-w-0"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                  <span className="truncate leading-none">Есть несохранённые правки</span>
                </motion.span>
              ) : (
                <motion.span
                  key="status-synced"
                  {...statusFlip}
                  className="h-[18px] inline-flex items-center gap-1 text-emerald-500 font-semibold leading-none shrink-0"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="leading-none">Синхронизировано</span>
                </motion.span>
              )}
            </AnimatePresence>
          </div>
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

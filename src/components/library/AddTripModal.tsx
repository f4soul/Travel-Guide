import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2,
  Upload,
  Compass,
  KeyRound,
  Clock,
  ClipboardPaste,
  Check,
  Palette,
  Sparkles,
  LayoutTemplate,
} from 'lucide-react';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useLibraryStore, TripMeta, isTripOwnerByMeta } from '../../store/useLibraryStore';
import { useUiStore } from '../../store/useUiStore';
import { showToast, copyToClipboard } from '../../lib/toast';
import { Modal } from '../ui/Modal';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { AnimateHeight } from '../ui/AnimateHeight';
import { DatePicker } from '../ui/DatePicker';
import { TripPinModal } from '../modals/TripPinModal';
import { auth } from '../../lib/firebase';
import {
  formatTripDates,
  formatCanonicalTripDates,
  toIsoDateInput,
  fromIsoDateInput,
  formatTripDuration,
  formatShortTripTitle,
  extractTripInfo,
  cacheTripInfo,
} from '../../lib/tripInfo';
import type { CountryPaletteMatch } from '../../lib/countryPalette';
import {
  isSupportedGuideFile,
  convertFileToMarkdown,
  convertClipboardToMarkdown,
  countMarkdownSections,
  SupportedFormat,
} from '../../lib/guideConverter';
import {
  GUIDE_TEMPLATES,
  GuideTemplateId,
  buildGuideFromTemplate,
  buildAiMasterPrompt,
  syncMarkdownPassportHeader,
} from '../../lib/guideTemplates';
import {
  generateSecureCode,
  hashTripPin,
  isTripUnlocked,
  markTripUnlocked,
  getRateLimitCooldown,
  recordFailedAttempt,
  clearRateLimit,
} from '../../lib/security';

interface AddTripModalProps {
  isOpen?: boolean;
  onClose: () => void;
  /** Какая вкладка открыта по умолчанию (сбрасывается при каждом открытии модалки) */
  initialTab?: 'create' | 'join';
}

type CreateSourceMode = 'file' | 'paste' | 'template';

// Пресеты акцентов, выровненные с дизайн-кодом Nomadic:
// первый — фирменный ржаво-оранжевый, далее читаемые в обеих темах тона.
const presets = [
  { light: '#c1440e', dark: '#e35a1c', label: 'Терракота' },
  { light: '#45B7D1', dark: '#2B8CBE', label: 'Лазурный' },
  { light: '#96CEB4', dark: '#6B8E23', label: 'Шалфей' },
  { light: '#c9a24b', dark: '#dcb358', label: 'Золото' },
  { light: '#D4A5A5', dark: '#BC8F8F', label: 'Пыльная роза' },
  { light: '#7C6FB0', dark: '#9B8FD1', label: 'Ирис' },
];

const FORMAT_BADGE_LABELS: Record<SupportedFormat, string> = {
  md: 'MD',
  docx: 'DOCX',
  pdf: 'PDF',
  html: 'HTML',
  txt: 'TXT',
};

function isValidHex(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex);
}

type UploadStage = 'idle' | 'reading' | 'saving' | 'finishing';

const STAGE_LABEL: Record<Exclude<UploadStage, 'idle'>, string> = {
  reading: 'Конвертируем документ...',
  saving: 'Сохраняем в облако...',
  finishing: 'Настраиваем поездку...',
};

export const AddTripModal: React.FC<AddTripModalProps> = ({
  isOpen = true,
  onClose,
  initialTab = 'create',
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(initialTab);
  const [sourceMode, setSourceMode] = useState<CreateSourceMode>('file');
  const isManualColorRef = useRef(false);
  const [matchedCountryPalette, setMatchedCountryPalette] = useState<CountryPaletteMatch | null>(null);

  // Единые поля паспорта поездки (без дублирования между шапкой и подвалом)
  const [title, setTitle] = useState('');
  const [dateFromIso, setDateFromIso] = useState('');
  const [dateToIso, setDateToIso] = useState('');
  const [tripRoute, setTripRoute] = useState('');

  // Каноническая строка дат формируется автоматически из выбранного диапазона календаря
  // (например: "15–30 января 2027" или "28 октября – 5 ноября 2026"), исключая риск опечаток
  const parsedStartDate = fromIsoDateInput(dateFromIso);
  const parsedEndDate = fromIsoDateInput(dateToIso) || parsedStartDate;
  const tripDates =
    parsedStartDate && parsedEndDate
      ? formatCanonicalTripDates(parsedStartDate, parsedEndDate)
      : '';
  const tripDurationDays =
    parsedStartDate && parsedEndDate
      ? Math.max(
          1,
          Math.round(
            (parsedEndDate.getTime() - parsedStartDate.getTime()) / (24 * 60 * 60 * 1000)
          ) + 1
        )
      : null;

  // Источники путеводителя
  const fileInputRef = useRef<HTMLInputElement>(null);
  const joinInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isConvertingFile, setIsConvertingFile] = useState(false);
  const [detectedFormat, setDetectedFormat] = useState<SupportedFormat | null>(null);
  const [markdownContent, setMarkdownContent] = useState('');
  const [sectionsCount, setSectionsCount] = useState(0);
  const [pastedText, setPastedText] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<GuideTemplateId>('daily');
  const [copiedAiPrompt, setCopiedAiPrompt] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [newTripPin, setNewTripPin] = useState('');
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle');

  const [accentColors, setAccentColors] = useState<{ light: string; dark: string }>({
    light: presets[0].light,
    dark: presets[0].dark,
  });
  const [hexInput, setHexInput] = useState(presets[0].light.toUpperCase());

  // Protected trip PIN prompt
  const [pinRequiredTrip, setPinRequiredTrip] = useState<{ code: string; meta: TripMeta } | null>(null);

  // Синхронный сброс всех полей при открытии модального окна,
  // чтобы отменённый ввод с прошлого раза никогда не оставался в полях
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setActiveTab(initialTab);
      setSourceMode('file');
      isManualColorRef.current = false;
      setMatchedCountryPalette(null);
      setAccentColors({ light: presets[0].light, dark: presets[0].dark });
      setHexInput(presets[0].light.toUpperCase());
      setTitle('');
      setDateFromIso('');
      setDateToIso('');
      setTripRoute('');
      setFile(null);
      setIsConvertingFile(false);
      setDetectedFormat(null);
      setMarkdownContent('');
      setSectionsCount(0);
      setPastedText('');
      setSelectedTemplate('daily');
      setCopiedAiPrompt(false);
      setIsDragging(false);
      setJoinCode('');
      setNewTripPin('');
      setUploadStage('idle');
      setPinRequiredTrip(null);
    }
  }

  // Полная очистка после завершения анимации закрытия (включая нативный input[type=file])
  useEffect(() => {
    if (isOpen) return;
    const timer = setTimeout(() => {
      isManualColorRef.current = false;
      setMatchedCountryPalette(null);
      setAccentColors({ light: presets[0].light, dark: presets[0].dark });
      setHexInput(presets[0].light.toUpperCase());
      setTitle('');
      setDateFromIso('');
      setDateToIso('');
      setTripRoute('');
      setFile(null);
      setIsConvertingFile(false);
      setDetectedFormat(null);
      setMarkdownContent('');
      setSectionsCount(0);
      setPastedText('');
      setSelectedTemplate('daily');
      setCopiedAiPrompt(false);
      setIsDragging(false);
      setJoinCode('');
      setNewTripPin('');
      setUploadStage('idle');
      setPinRequiredTrip(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Rate-limiting for brute force prevention
  const [cooldown, setCooldown] = useState(() => getRateLimitCooldown('join_trip'));
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  // Автофокус на поле кода при переключении на вкладку «По коду»
  useEffect(() => {
    if (activeTab === 'join' && isOpen && cooldown <= 0) {
      const t = setTimeout(() => joinInputRef.current?.focus(), 220);
      return () => clearTimeout(t);
    }
  }, [activeTab, isOpen, cooldown]);

  const { libraryCode, userName, userUid, setTripCode } = useAppStore();
  const { uploadGuideContent, addTripToLibrary, fetchTripMeta } = useLibraryStore();

  const isPresetSelected = presets.some(
    (p) => p.light.toLowerCase() === accentColors.light.toLowerCase()
  );

  const handleSelectPreset = (preset: { light: string; dark: string }) => {
    isManualColorRef.current = true;
    setMatchedCountryPalette(null);
    setAccentColors({ light: preset.light, dark: preset.dark });
    setHexInput(preset.light.toUpperCase());
  };

  const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    isManualColorRef.current = true;
    setMatchedCountryPalette(null);
    const val = e.target.value;
    setHexInput(val.toUpperCase());
    const matched = presets.find((p) => p.light.toLowerCase() === val.toLowerCase());
    if (matched) {
      setAccentColors({ light: matched.light, dark: matched.dark });
    } else {
      setAccentColors({ light: val, dark: val });
    }
  };

  const handleHexInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    isManualColorRef.current = true;
    setMatchedCountryPalette(null);
    const raw = e.target.value.replace(/[^0-9A-Fa-f]/g, '').slice(0, 6).toUpperCase();
    const formatted = `#${raw}`;
    setHexInput(formatted);
    if (raw.length === 6 && isValidHex(formatted)) {
      const matched = presets.find((p) => p.light.toLowerCase() === formatted.toLowerCase());
      if (matched) {
        setAccentColors({ light: matched.light, dark: matched.dark });
      } else {
        setAccentColors({ light: formatted, dark: formatted });
      }
    }
  };

  const handleHexInputBlur = () => {
    if (!isValidHex(hexInput)) {
      setHexInput(accentColors.light.toUpperCase());
    }
  };

  // Автоматический подбор акцентного цвета СТРОГО по полю «Страна» (title).
  // Никакие служебные слова из шаблона или городов маршрута не перебивают выбранную страну.
  useEffect(() => {
    if (isManualColorRef.current) return;

    const cleanCountryInput = title.trim();
    if (!cleanCountryInput) {
      setMatchedCountryPalette(null);
      setAccentColors({ light: presets[0].light, dark: presets[0].dark });
      setHexInput(presets[0].light.toUpperCase());
      return;
    }

    let cancelled = false;
    import('../../lib/countryPalette').then(({ detectCountryPalette }) => {
      if (cancelled || isManualColorRef.current) return;
      const match = detectCountryPalette({ title: cleanCountryInput });
      if (match) {
        setAccentColors({ light: match.light, dark: match.dark });
        setHexInput(match.light.toUpperCase());
        setMatchedCountryPalette(match);
      } else {
        setMatchedCountryPalette(null);
        setAccentColors({ light: presets[0].light, dark: presets[0].dark });
        setHexInput(presets[0].light.toUpperCase());
      }
    });

    return () => {
      cancelled = true;
    };
  }, [title]);

  // Заполнение полей паспорта из распознанного файла или вставленного текста
  const applyParsedGuideFromSource = (
    md: string,
    format: SupportedFormat,
    fallbackTitle?: string
  ) => {
    setMarkdownContent(md);
    setDetectedFormat(format);
    setSectionsCount(countMarkdownSections(md));

    const info = extractTripInfo(md);

    // 1. Страна / направление
    if (info.title) {
      setTitle(formatShortTripTitle(info.title, info.title));
    } else if (fallbackTitle && !title.trim()) {
      setTitle(formatShortTripTitle(fallbackTitle, fallbackTitle));
    } else if (!title.trim() && info.route && info.route.length > 0) {
      const routeSnapshot = info.route;
      import('../../lib/countryPalette').then(({ detectCountryPalette }) => {
        const byRoute = detectCountryPalette({ route: routeSnapshot });
        if (byRoute) {
          setTitle((prev) => (prev.trim() ? prev : byRoute.country));
        }
      });
    }

    // 2. Города маршрута
    if (info.route && info.route.length > 0) {
      setTripRoute(info.route.join(', '));
    } else if (info.subtitle && !tripRoute.trim()) {
      setTripRoute(info.subtitle);
    }

    // 3. Даты поездки (автоматически заполняем календарный диапазон)
    if (info.dateFrom && info.dateTo) {
      setDateFromIso(toIsoDateInput(info.dateFrom));
      setDateToIso(toIsoDateInput(info.dateTo));
    }
  };

  const handleDateFromChange = (nextFrom: string) => {
    setDateFromIso(nextFrom);
    if (nextFrom && (!dateToIso || dateToIso < nextFrom)) {
      setDateToIso(nextFrom);
    }
  };

  const handleDateToChange = (nextTo: string) => {
    setDateToIso(nextTo);
    if (nextTo && dateFromIso && nextTo < dateFromIso) {
      setDateFromIso(nextTo);
    } else if (nextTo && !dateFromIso) {
      setDateFromIso(nextTo);
    }
  };

  const processFile = async (selected: File) => {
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
    setUploadStage('idle');

    try {
      const res = await convertFileToMarkdown(selected);
      applyParsedGuideFromSource(res.markdown, res.format, res.detectedTitle || undefined);
      if (res.format !== 'md') {
        showToast(`Файл ${FORMAT_BADGE_LABELS[res.format]} преобразован в путеводитель`);
      }
    } catch (err: any) {
      console.warn('File conversion error:', err);
      showToast(err?.message || 'Не удалось разобрать выбранный файл');
      setFile(null);
    } finally {
      setIsConvertingFile(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processFile(selected);
    }
  };

  // Обработка «Умной вставки» (перехват HTML из Google Docs / Notion / ИИ или плоского текста)
  const handleSmartPasteEvent = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const htmlData = e.clipboardData?.getData('text/html');
    const plainData = e.clipboardData?.getData('text/plain');

    if (htmlData && /<(?:h[1-6]|table|ul|ol|blockquote|strong|b)/i.test(htmlData)) {
      e.preventDefault();
      const res = convertClipboardToMarkdown(htmlData, plainData, title.trim() || undefined);
      setPastedText(res.markdown);
      applyParsedGuideFromSource(res.markdown, res.format, res.detectedTitle || undefined);
      showToast('Форматирование (заголовки, списки, таблицы) сохранено');
    }
  };

  const handlePasteTextChange = (raw: string) => {
    setPastedText(raw);
    if (!raw.trim()) {
      setMarkdownContent('');
      setSectionsCount(0);
      return;
    }
    const res = convertClipboardToMarkdown(null, raw, title.trim() || undefined);
    applyParsedGuideFromSource(res.markdown, res.format, res.detectedTitle || undefined);
  };

  const handleQuickClipboardPasteButton = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast('Буфер обмена пуст');
        return;
      }
      const res = convertClipboardToMarkdown(null, text, title.trim() || undefined);
      setPastedText(res.markdown);
      applyParsedGuideFromSource(res.markdown, res.format, res.detectedTitle || undefined);
      showToast('Текст вставлен и разобран');
    } catch {
      showToast('Нажмите Ctrl+V / Cmd+V прямо в текстовом поле');
    }
  };

  // Автоматическая сборка путеводителя в режиме «Шаблон и ИИ» из единых полей Паспорта
  useEffect(() => {
    if (sourceMode !== 'template') return;
    const generated = buildGuideFromTemplate(selectedTemplate, {
      title: title.trim() || undefined,
      routeInput: tripRoute.trim() || undefined,
      datesInput: tripDates.trim() || undefined,
    });
    setMarkdownContent(generated);
    setDetectedFormat('md');
    setSectionsCount(countMarkdownSections(generated));
  }, [sourceMode, selectedTemplate, title, tripRoute, tripDates]);

  const handleSwitchSourceMode = (nextMode: CreateSourceMode) => {
    setSourceMode(nextMode);
    if (nextMode === 'file' && file) {
      // Пересчитываем из файла, если он уже был выбран
      processFile(file);
    } else if (nextMode === 'paste' && pastedText.trim()) {
      handlePasteTextChange(pastedText);
    }
  };

  const handleCopyAiMasterPrompt = () => {
    const fallbackRoute =
      !tripRoute.trim() && matchedCountryPalette
        ? matchedCountryPalette.defaultCities.join(' → ')
        : undefined;

    const activeTpl = GUIDE_TEMPLATES.find((t) => t.id === selectedTemplate);
    const prompt = buildAiMasterPrompt({
      templateId: selectedTemplate,
      title: title.trim() || undefined,
      routeInput: tripRoute.trim() || fallbackRoute,
      datesInput: tripDates.trim() || undefined,
    });
    copyToClipboard(
      prompt,
      `Мастер-промпт «${activeTpl?.title || 'По дням'}» скопирован! Вставьте в ChatGPT / Claude / Gemini`
    );
    setCopiedAiPrompt(true);
    setTimeout(() => setCopiedAiPrompt(false), 2500);
  };

  const handlePasteCode = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const clean = text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (clean) {
        setJoinCode(clean);
        joinInputRef.current?.focus();
      } else {
        showToast('В буфере обмена нет кода поездки');
      }
    } catch {
      showToast('Не удалось прочитать буфер обмена');
    }
  };

  const proceedJoin = async (code: string, meta: TripMeta) => {
    if (!libraryCode) return;
    clearRateLimit('join_trip');
    await addTripToLibrary(libraryCode, code, meta);

    if (userName && (userUid || auth.currentUser?.uid)) {
      await registerAuthor(userName, code);
    }

    setTripCode(code);
    useUiStore.getState().setShowLibrary(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'create') {
      if (!markdownContent.trim() || !title.trim() || !libraryCode) return;

      try {
        setUploadStage('saving');
        const newCode = generateSecureCode(6);
        const currentUid = userUid || auth.currentUser?.uid || null;

        let pinHash: string | null = null;
        if (newTripPin.trim() && newTripPin.trim().length >= 4) {
          pinHash = await hashTripPin(newTripPin.trim(), newCode);
        }

        const shortTitle = formatShortTripTitle(title.trim(), title.trim());

        // Синхронизируем шапку Markdown с полями Паспорта поездки
        const finalMarkdown = syncMarkdownPassportHeader(markdownContent, {
          title: shortTitle,
          routeInput:
            tripRoute.trim() ||
            (sourceMode === 'template' && matchedCountryPalette
              ? matchedCountryPalette.defaultCities.join(', ')
              : undefined),
          datesInput: tripDates.trim() || undefined,
        });

        const parsedFinal = extractTripInfo(finalMarkdown);
        const finalSubtitle =
          tripRoute.trim() ||
          (parsedFinal.route && parsedFinal.route.length > 0
            ? parsedFinal.route.join(' → ')
            : parsedFinal.subtitle || '');

        const allOwnerUids = Array.from(
          new Set(
            [currentUid, ...(useAppStore.getState().linkedUids || [])].filter(
              (id): id is string => typeof id === 'string' && id.length > 0
            )
          )
        );

        let resolvedLight = accentColors.light;
        let resolvedDark = accentColors.dark;
        if (!isManualColorRef.current) {
          try {
            const { detectCountryPalette } = await import('../../lib/countryPalette');
            const matchedPalette = detectCountryPalette({
              title: shortTitle,
              route: parsedFinal.route || undefined,
            });
            if (matchedPalette) {
              resolvedLight = matchedPalette.light;
              resolvedDark = matchedPalette.dark;
            }
          } catch {
            // fallback to current state
          }
        }

        const meta: TripMeta = {
          title: shortTitle,
          subtitle: finalSubtitle,
          accentColor: resolvedLight,
          accentColorDark: resolvedDark,
          author: userName || 'Unknown',
          authorId: currentUid,
          ownerUid: currentUid,
          ownerUids: allOwnerUids,
          isLocked: false,
          hasPin: !!pinHash,
          pinHash: pinHash,
          createdAt: Date.now(),
        };

        await uploadGuideContent(newCode, finalMarkdown);
        cacheTripInfo(newCode, parsedFinal);

        setUploadStage('finishing');
        await addTripToLibrary(libraryCode, newCode, meta);
        markTripUnlocked(newCode);

        setTripCode(newCode);
        useUiStore.getState().setShowLibrary(false);
        window.scrollTo({ top: 0, behavior: 'instant' });
        onClose();
      } catch (e) {
        console.warn(e);
        showToast('Ошибка сохранения путеводителя.');
      } finally {
        setUploadStage('idle');
      }
    } else {
      if (cooldown > 0) {
        showToast(`Слишком много попыток. Подождите ${cooldown} сек.`);
        return;
      }
      if (!joinCode.trim() || !libraryCode) return;
      const code = joinCode.trim().toUpperCase();
      setUploadStage('finishing');

      try {
        const meta = await fetchTripMeta(code);
        if (!meta) {
          const waitSec = recordFailedAttempt('join_trip', 3, 30);
          if (waitSec > 0) setCooldown(waitSec);
          showToast(
            waitSec > 0
              ? 'Слишком много попыток. Подождите 30 сек.'
              : 'Поездка с таким кодом не найдена.'
          );
          setUploadStage('idle');
          return;
        }

        const currentUid = userUid || auth.currentUser?.uid;
        const isOwner = isTripOwnerByMeta(meta, currentUid, useAppStore.getState().linkedUids, userName);

        if (meta.isLocked && !isOwner) {
          const waitSec = recordFailedAttempt('join_trip', 3, 30);
          if (waitSec > 0) setCooldown(waitSec);
          showToast('Поездка закрыта создателем для новых участников.');
          setUploadStage('idle');
          return;
        }

        if ((meta.hasPin || meta.pinHash) && !isOwner && !isTripUnlocked(code)) {
          setPinRequiredTrip({ code, meta });
          setUploadStage('idle');
          return;
        }

        await proceedJoin(code, meta);
      } catch (e) {
        console.warn(e);
        showToast('Ошибка подключения к поездке.');
      } finally {
        setUploadStage('idle');
      }
    }
  };

  // Динамическая подсказка городов в зависимости от распознанной страны
  const routePlaceholder = matchedCountryPalette
    ? matchedCountryPalette.defaultCities.join(', ')
    : 'Токио, Киото, Осака...';

  const isUploading = uploadStage !== 'idle' || isConvertingFile;
  const isSubmitDisabled =
    isUploading ||
    (activeTab === 'create' && (!markdownContent.trim() || !title.trim())) ||
    (activeTab === 'join' && (joinCode.trim().length !== 6 || cooldown > 0));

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
        disabled={isSubmitDisabled}
        className="h-[42px] px-5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-[opacity,transform] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm"
      >
        {isUploading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              {isConvertingFile
                ? 'Разбираем файл...'
                : activeTab === 'create'
                ? STAGE_LABEL[uploadStage as Exclude<UploadStage, 'idle'>]
                : 'Подключение...'}
            </span>
          </>
        ) : activeTab === 'create' ? (
          'Создать'
        ) : (
          'Подключиться'
        )}
      </button>
    </>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        preventBackdropClose={isUploading}
        maxWidth="lg"
        title="Добавить поездку"
        subtitle={
          activeTab === 'create'
            ? 'Паспорт маршрута и текст путеводителя'
            : 'Введите 6-значный код поездки'
        }
        icon={<Compass className="w-5 h-5" />}
        footer={footerActions}
        onSubmit={handleSubmit}
      >
        <div className="flex flex-col">
          {/* Переключатель: Новая поездка | По коду */}
          <SegmentedTabs
            className="mb-3.5"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'create', label: 'Новая поездка' },
              { value: 'join', label: 'По коду' },
            ]}
          />

          <AnimateHeight>
            <AnimatePresence mode="popLayout" initial={false}>
              {activeTab === 'create' ? (
                <motion.div
                  key="tab-create"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeOut' } }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="w-full flex flex-col gap-3.5"
                >
                  {/* ШАГ 1: Паспорт поездки (Единый блок основных данных карточки) */}
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--highlight-bg)]/45 p-3 sm:p-3.5 flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="flex flex-col">
                        <div className="flex items-baseline justify-between gap-2 mb-1.5">
                          <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Страна
                          </label>
                        </div>
                        <input
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          required
                          placeholder="Япония, Доминикана..."
                          autoCapitalize="words"
                          enterKeyHint="next"
                          className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-sm font-medium text-[var(--text-color)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                        />
                      </div>

                      <div className="flex flex-col">
                        <div className="flex items-baseline justify-between gap-2 mb-1.5">
                          <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Города маршрута
                          </label>
                        </div>
                        <input
                          type="text"
                          value={tripRoute}
                          onChange={(e) => setTripRoute(e.target.value)}
                          placeholder={routePlaceholder}
                          autoCapitalize="words"
                          enterKeyHint="done"
                          className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-sm font-medium text-[var(--text-color)] placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                        />
                      </div>
                    </div>

                    {/* Структурированный выбор дат поездки (исключает ошибки ручного ввода) */}
                    <div className="flex flex-col">
                      <div className="flex items-baseline justify-between gap-2 mb-1.5">
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Даты поездки
                        </label>
                        {parsedStartDate && parsedEndDate ? (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] font-semibold text-[var(--accent-color)] truncate tabular-nums">
                              {formatTripDates(parsedStartDate, parsedEndDate)}
                              {tripDurationDays ? ` · ${formatTripDuration(tripDurationDays, true)}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDateFromIso('');
                                setDateToIso('');
                              }}
                              className="text-[10px] text-[var(--text-muted)] hover:text-[var(--text-color)] px-1 rounded cursor-pointer bg-transparent border-none leading-none"
                              title="Очистить даты"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium text-[var(--text-muted)]/75">
                            опционально
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <DatePicker
                          placeholder="Начало"
                          value={dateFromIso}
                          rangeStart={dateFromIso}
                          rangeEnd={dateToIso}
                          onChange={(iso) => handleDateFromChange(iso)}
                          ariaLabel="Дата начала поездки"
                        />

                        <DatePicker
                          placeholder="Возврат"
                          value={dateToIso}
                          minDate={dateFromIso || undefined}
                          rangeStart={dateFromIso}
                          rangeEnd={dateToIso}
                          onChange={(iso) => handleDateToChange(iso)}
                          ariaLabel="Дата окончания поездки"
                        />
                      </div>
                    </div>
                  </div>

                  {/* ШАГ 2: Источник текста путеводителя */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Содержимое путеводителя
                      </label>
                      <span className="text-[11px] font-medium text-[var(--text-muted)]/75">
                        {sourceMode === 'file'
                          ? 'Авторазбор паспорта из файла'
                          : sourceMode === 'paste'
                          ? 'Из чата ИИ, Notion или Docs'
                          : 'Готовый каркас маршрута'}
                      </span>
                    </div>

                    <SegmentedTabs
                      size="sm"
                      value={sourceMode}
                      onChange={handleSwitchSourceMode}
                      options={[
                        { value: 'file', label: 'Файл', icon: <Upload className="w-3.5 h-3.5" /> },
                        {
                          value: 'paste',
                          label: 'Текст',
                          icon: <ClipboardPaste className="w-3.5 h-3.5" />,
                        },
                        {
                          value: 'template',
                          label: 'Шаблон и ИИ',
                          icon: <Sparkles className="w-3.5 h-3.5" />,
                        },
                      ]}
                    />

                    {/* Контент выбранного источника */}
                    {sourceMode === 'file' && (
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
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) processFile(dropped);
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
                                    {FORMAT_BADGE_LABELS[detectedFormat]}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[var(--text-muted)] truncate">
                                {(file.size / 1024).toFixed(1)} КБ • Распознано разделов: {sectionsCount}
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
                                {isDragging
                                  ? 'Отпустите файл здесь'
                                  : 'Перетащите или выберите файл путеводителя'}
                              </p>
                              <p className="text-xs text-[var(--text-muted)] leading-snug">
                                Word (.docx), PDF (.pdf), Текст (.txt), HTML (.html) или Markdown (.md)
                              </p>
                            </div>
                          </>
                        )}
                        <input
                          type="file"
                          accept=".md,.markdown,.docx,.pdf,.txt,.html,.htm,text/markdown,text/plain,text/html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={handleFileChange}
                          ref={fileInputRef}
                          className="hidden"
                        />
                      </div>
                    )}

                    {sourceMode === 'paste' && (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[var(--text-muted)] truncate">
                            Текст маршрута или ответ ИИ:
                          </span>
                          <button
                            type="button"
                            onClick={handleQuickClipboardPasteButton}
                            className="shrink-0 h-7 px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--highlight-bg)] hover:bg-[var(--surface-color)] text-xs font-semibold text-[var(--text-color)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                            <span>Из буфера</span>
                          </button>
                        </div>
                        <textarea
                          value={pastedText}
                          onPaste={handleSmartPasteEvent}
                          onChange={(e) => handlePasteTextChange(e.target.value)}
                          rows={4}
                          placeholder="Вставьте сюда текст путеводителя из ChatGPT, Claude, Google Docs или заметок..."
                          className="w-full min-h-[104px] max-h-[180px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl p-3 text-xs sm:text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors resize-y leading-relaxed"
                        />
                      </div>
                    )}

                    {sourceMode === 'template' && (
                      <div className="flex flex-col gap-2">
                        {/* 3 симметричные карточки шаблонов структуры */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {GUIDE_TEMPLATES.map((tpl) => {
                            const isSelected = selectedTemplate === tpl.id;
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => {
                                  setSelectedTemplate(tpl.id);
                                  setCopiedAiPrompt(false);
                                }}
                                className={`text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                                  isSelected
                                    ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/10 shadow-2xs'
                                    : 'border-[var(--border-color)] bg-[var(--bg-color)] hover:bg-[var(--highlight-bg)]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5 w-full">
                                  <div
                                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                                      isSelected
                                        ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]'
                                        : 'bg-[var(--highlight-bg)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    <LayoutTemplate className="w-3.5 h-3.5" />
                                  </div>
                                  <span
                                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                                      isSelected
                                        ? 'bg-[var(--accent-color)]/20 text-[var(--accent-color)]'
                                        : 'bg-[var(--highlight-bg)] text-[var(--text-muted)]'
                                    }`}
                                  >
                                    {tpl.badge}
                                  </span>
                                </div>
                                <div className="text-xs sm:text-[13px] font-bold text-[var(--text-color)] leading-snug">
                                  {tpl.title}
                                </div>
                                <p className="text-[11px] text-[var(--text-muted)] leading-snug m-0">
                                  {tpl.subtitle}
                                </p>
                              </button>
                            );
                          })}
                        </div>

                        {/* Кнопка генератора Мастер-промпта для ИИ (адаптируется под выбранный шаблон) */}
                        <button
                          type="button"
                          onClick={handleCopyAiMasterPrompt}
                          className="w-full h-[42px] px-3.5 rounded-xl border border-[var(--accent-color)]/35 bg-[var(--accent-color)]/8 hover:bg-[var(--accent-color)]/14 text-xs font-semibold text-[var(--text-color)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          {copiedAiPrompt ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                              <span className="truncate">
                                Промпт «{GUIDE_TEMPLATES.find((t) => t.id === selectedTemplate)?.title}» скопирован!
                              </span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                              <span className="truncate">
                                Скопировать промпт для ИИ · {GUIDE_TEMPLATES.find((t) => t.id === selectedTemplate)?.title}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* ШАГ 3: Цветовой акцент (Авто по стране, пресет или HEX) */}
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] shrink-0">
                        Цветовой акцент
                      </label>
                      {matchedCountryPalette ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors min-w-0 max-w-[230px] sm:max-w-none"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${matchedCountryPalette.light} 14%, transparent)`,
                            borderColor: `color-mix(in srgb, ${matchedCountryPalette.light} 32%, transparent)`,
                            color: matchedCountryPalette.light,
                          }}
                        >
                          <Sparkles className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {matchedCountryPalette.paletteName}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--text-muted)]/75 normal-case truncate">
                          Авто по стране, пресет или HEX
                        </span>
                      )}
                    </div>

                    {/* Контейнер палитры с запасом p-1, чтобы обводка первого кружка никогда не обрезалась слева */}
                    <div className="flex items-center justify-between gap-2.5 flex-wrap p-1">
                      <div className="flex items-center gap-1.5 sm:gap-2">
                        {presets.map((preset, i) => {
                          const isSelected =
                            accentColors.light.toLowerCase() === preset.light.toLowerCase();
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleSelectPreset(preset)}
                              title={preset.label}
                              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 transition-[transform,opacity,border-color] cursor-pointer shrink-0 ${
                                isSelected
                                  ? 'scale-105 border-[var(--text-color)] shadow-sm ring-2 ring-[var(--accent-color)]/25'
                                  : 'border-transparent hover:scale-105 opacity-80 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: preset.light }}
                              aria-label={`Цветовой пресет: ${preset.label}`}
                            />
                          );
                        })}
                      </div>

                      {/* Кастомный выбор из палитры + ввод HEX-кода */}
                      <div
                        className={`flex items-center gap-1.5 h-[38px] pl-1.5 pr-2.5 rounded-xl bg-[var(--bg-color)] border transition-colors ${
                          !isPresetSelected
                            ? 'border-[var(--text-color)] ring-2 ring-[var(--accent-color)]/20'
                            : 'border-[var(--border-color)] focus-within:border-[var(--accent-color)]'
                        }`}
                      >
                        <label
                          className="relative w-6 h-6 rounded-lg overflow-hidden cursor-pointer flex items-center justify-center shrink-0 border border-black/15 dark:border-white/20 shadow-2xs transition-transform active:scale-95"
                          style={{ backgroundColor: accentColors.light }}
                          title="Выбрать произвольный цвет из палитры"
                        >
                          <input
                            type="color"
                            value={isValidHex(accentColors.light) ? accentColors.light : '#c1440e'}
                            onChange={handleColorPickerChange}
                            className="sr-only"
                            aria-label="Выбрать цвет из палитры"
                          />
                          <Palette className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)] pointer-events-none" />
                        </label>

                        <input
                          type="text"
                          value={hexInput}
                          onChange={handleHexInputChange}
                          onBlur={handleHexInputBlur}
                          maxLength={7}
                          placeholder="#C1440E"
                          spellCheck={false}
                          autoCapitalize="characters"
                          aria-label="HEX-код цвета"
                          className="w-[68px] bg-transparent border-none p-0 text-xs font-mono font-semibold uppercase tracking-wider text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* ШАГ 4: Опциональная защита PIN-кодом */}
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Защитить PIN-кодом</span>
                      </label>
                      <span className="text-[11px] font-medium text-[var(--text-muted)]/75 normal-case">
                        опционально
                      </span>
                    </div>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={newTripPin}
                      onChange={(e) => setNewTripPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="4–8 цифр для приватного доступа попутчиков"
                      className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-left font-mono text-base font-semibold tracking-[0.18em] text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                    />
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="tab-join"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeOut' } }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="w-full flex flex-col gap-3.5"
                >
                  {cooldown > 0 && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-xs flex items-center gap-2">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>Слишком много попыток. Повторный ввод доступен через {cooldown} сек.</span>
                    </div>
                  )}

                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Код поездки
                      </label>
                      <span className="text-[11px] font-medium text-[var(--text-muted)]/75 normal-case">
                        6 символов
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={joinInputRef}
                        type="text"
                        value={joinCode}
                        onChange={(e) =>
                          setJoinCode(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                          )
                        }
                        required
                        disabled={cooldown > 0}
                        minLength={6}
                        maxLength={6}
                        placeholder="Например: ABC123"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck="false"
                        enterKeyHint="done"
                        className="flex-1 min-w-0 h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-left font-mono text-base font-semibold uppercase tracking-[0.18em] text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed box-border"
                      />
                      <button
                        type="button"
                        onClick={handlePasteCode}
                        disabled={cooldown > 0}
                        className="shrink-0 h-[42px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs sm:text-sm font-semibold bg-[var(--highlight-bg)] text-[var(--text-color)] hover:bg-[var(--border-color)] transition-colors cursor-pointer border border-[var(--border-color)] disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Вставить из буфера обмена"
                      >
                        <ClipboardPaste className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                        <span>Вставить</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-snug">
                      Код передаёт автор или попутчик через кнопку «Поделиться». После подключения путеводитель появится в вашей библиотеке со всеми совместными заметками.
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </AnimateHeight>
        </div>
      </Modal>

      {pinRequiredTrip && (
        <TripPinModal
          isOpen={!!pinRequiredTrip}
          tripCode={pinRequiredTrip.code}
          tripTitle={pinRequiredTrip.meta.title}
          storedPinHash={pinRequiredTrip.meta.pinHash || ''}
          onSuccess={() => {
            const t = pinRequiredTrip;
            setPinRequiredTrip(null);
            proceedJoin(t.code, t.meta);
          }}
          onCancel={() => setPinRequiredTrip(null)}
        />
      )}
    </>
  );
};

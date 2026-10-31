import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, Upload, FileText, Compass, KeyRound, Clock, ClipboardPaste, Check, Palette } from 'lucide-react';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useLibraryStore, TripMeta } from '../../store/useLibraryStore';
import { useUiStore } from '../../store/useUiStore';
import { showToast } from '../../lib/toast';
import { Modal } from '../ui/Modal';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { AnimateHeight } from '../ui/AnimateHeight';
import { TripPinModal } from '../modals/TripPinModal';
import { auth } from '../../lib/firebase';
import {
  formatTripDates,
  extractTripInfo,
  TripInfo,
} from '../../lib/tripInfo';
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

function isValidHex(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex);
}

type UploadStage = 'idle' | 'reading' | 'saving' | 'finishing';

const STAGE_LABEL: Record<Exclude<UploadStage, 'idle'>, string> = {
  reading: 'Читаем файл...',
  saving: 'Сохраняем в облако...',
  finishing: 'Настраиваем поездку...',
};

export const AddTripModal: React.FC<AddTripModalProps> = ({
  isOpen = true,
  onClose,
  initialTab = 'create',
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>(initialTab);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }

  const fileInputRef = useRef<HTMLInputElement>(null);
  const joinInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [newTripPin, setNewTripPin] = useState('');
  const [uploadStage, setUploadStage] = useState<UploadStage>('idle');

  // Метаданные, автоматически распознанные из загруженного файла
  const [parsedPreview, setParsedPreview] = useState<TripInfo | null>(null);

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

  // Protected trip PIN prompt
  const [pinRequiredTrip, setPinRequiredTrip] = useState<{ code: string; meta: TripMeta } | null>(null);

  const { libraryCode, userName, userUid, setTripCode } = useAppStore();
  const { uploadGuideContent, addTripToLibrary, fetchTripMeta } = useLibraryStore();

  const [accentColors, setAccentColors] = useState<{ light: string; dark: string }>({
    light: presets[0].light,
    dark: presets[0].dark,
  });
  const [hexInput, setHexInput] = useState(presets[0].light.toUpperCase());

  const isPresetSelected = presets.some(
    (p) => p.light.toLowerCase() === accentColors.light.toLowerCase()
  );

  const handleSelectPreset = (preset: { light: string; dark: string }) => {
    setAccentColors({ light: preset.light, dark: preset.dark });
    setHexInput(preset.light.toUpperCase());
  };

  const handleColorPickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const processFile = (selected: File) => {
    if (!selected.name.endsWith('.md') && !selected.type.includes('markdown')) {
      showToast('Пожалуйста, выберите файл .md');
      return;
    }
    if (selected.size === 0) {
      showToast('Выбранный файл пуст');
      return;
    }
    setFile(selected);
    // Читаем файл один раз: автозаголовок + превью маршрута/дат
    setUploadStage('idle');
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const info = extractTripInfo(text);
      setParsedPreview(info?.title || info?.route || info?.dateFrom ? info : null);
      if (info.title) {
        setTitle(info.title);
      } else {
        const h1Match = text.match(/^#\s+(.+)$/m);
        setTitle(h1Match && h1Match[1] ? h1Match[1].trim() : selected.name.replace('.md', ''));
      }
    };
    reader.readAsText(selected);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      processFile(selected);
    }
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

    // Register author right away to get permissions for own notes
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
      if (!file || !title.trim() || !libraryCode) return;

      try {
        setUploadStage('reading');
        const text = await file.text();

        setUploadStage('saving');
        const newCode = generateSecureCode(6);
        const currentUid = userUid || auth.currentUser?.uid || null;

        let pinHash: string | null = null;
        if (newTripPin.trim() && newTripPin.trim().length >= 4) {
          pinHash = await hashTripPin(newTripPin.trim(), newCode);
        }

        const meta: TripMeta = {
          title: title.trim(),
          subtitle: subtitle.trim(),
          accentColor: accentColors.light,
          accentColorDark: accentColors.dark,
          author: userName || 'Unknown',
          authorId: currentUid,
          ownerUid: currentUid,
          isLocked: false,
          hasPin: !!pinHash,
          pinHash: pinHash,
          createdAt: Date.now()
        };

        await uploadGuideContent(newCode, text);

        setUploadStage('finishing');
        await addTripToLibrary(libraryCode, newCode, meta);
        markTripUnlocked(newCode);

        setTripCode(newCode);
        useUiStore.getState().setShowLibrary(false);
        window.scrollTo({ top: 0, behavior: 'instant' });
        onClose();
      } catch (e) {
        console.warn(e);
        showToast('Ошибка загрузки путеводителя.');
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
          showToast(waitSec > 0 ? 'Слишком много попыток. Подождите 30 сек.' : 'Поездка с таким кодом не найдена.');
          setUploadStage('idle');
          return;
        }

        const currentUid = userUid || auth.currentUser?.uid;
        const isOwner = meta.ownerUid && meta.ownerUid === currentUid;

        // Check if trip is locked by owner
        if (meta.isLocked && !isOwner) {
          const waitSec = recordFailedAttempt('join_trip', 3, 30);
          if (waitSec > 0) setCooldown(waitSec);
          showToast('Поездка закрыта создателем для новых участников.');
          setUploadStage('idle');
          return;
        }

        // Check if trip is protected by PIN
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

  const isUploading = uploadStage !== 'idle';
  const isSubmitDisabled =
    isUploading ||
    (activeTab === 'create' && (!file || !title.trim())) ||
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
              {activeTab === 'create'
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
        subtitle={activeTab === 'create' ? 'Загрузите Markdown-путеводитель' : 'Введите 6-значный код поездки'}
        icon={<Compass className="w-5 h-5" />}
        footer={footerActions}
        onSubmit={handleSubmit}
      >
        <div className="flex flex-col">
          {/* Tab Switcher */}
          <SegmentedTabs
            className="mb-3.5"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'create', label: 'Новая' },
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
                  {/* File Upload Dropzone — компактный горизонтальный блок */}
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                      Файл путеводителя (.md)
                    </label>
                    <div
                      className={`border-2 border-dashed rounded-xl py-2.5 px-3.5 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                        isDragging
                          ? 'border-[var(--accent-color)] bg-[var(--highlight-bg)]'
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
                        const dropped = e.dataTransfer.files?.[0];
                        if (dropped) processFile(dropped);
                      }}
                    >
                      {file ? (
                        <>
                          <div className="w-9 h-9 rounded-xl bg-[var(--accent-color)]/10 text-[var(--accent-color)] flex items-center justify-center shrink-0">
                            <Check className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[var(--text-color)] truncate">{file.name}</p>
                            <p className="text-xs text-[var(--text-muted)] truncate">
                              {(file.size / 1024).toFixed(1)} КБ • Нажмите или перетащите для замены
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
                              {isDragging ? 'Отпустите файл здесь' : 'Перетащите или выберите .md файл'}
                            </p>
                            <p className="text-xs text-[var(--text-muted)]">
                              Формат Markdown (.md)
                            </p>
                          </div>
                        </>
                      )}
                      <input
                        type="file"
                        accept=".md,text/markdown"
                        onChange={handleFileChange}
                        ref={fileInputRef}
                        className="hidden"
                      />
                    </div>

                    {/* Автопревью: маршрут и даты, распознанные из файла */}
                    {parsedPreview && (parsedPreview.route || parsedPreview.dateFrom) && (
                      <div className="mt-2 rounded-xl border border-[var(--border-color)] bg-[var(--highlight-bg)] px-3 py-2 text-xs flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-color)]">
                          <FileText className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                          <span>Распознано:</span>
                        </span>
                        {parsedPreview.route && parsedPreview.route.length > 0 && (
                          <span className="text-[var(--text-muted)] truncate">
                            {parsedPreview.route.join(' → ')}
                          </span>
                        )}
                        {parsedPreview.dateFrom && parsedPreview.dateTo && (
                          <span className="text-[var(--text-color)] font-medium tabular-nums">
                            {formatTripDates(parsedPreview.dateFrom, parsedPreview.dateTo)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Title & Subtitle Fields — строго выровненные в одну линию подписи и поля */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-col">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                          Название поездки
                        </label>
                      </div>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        required
                        placeholder="Например: Италия 2026"
                        autoCapitalize="sentences"
                        enterKeyHint="next"
                        className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                      />
                    </div>

                    <div className="flex flex-col">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                          Подзаголовок
                        </label>
                        <span className="text-[10px] text-[var(--text-muted)] opacity-70 font-normal normal-case shrink-0">
                          опционально
                        </span>
                      </div>
                      <input
                        type="text"
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        placeholder="Рим, Флоренция, Венеция"
                        autoCapitalize="sentences"
                        enterKeyHint="done"
                        className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                      />
                    </div>
                  </div>

                  {/* Accent Color Presets + Custom Color Picker & HEX Input */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Цветовой акцент
                      </label>
                      <span className="text-[10px] text-[var(--text-muted)] opacity-70 font-normal normal-case">
                        Пресет, палитра или HEX-код
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2.5 flex-wrap py-1 px-1 -mx-1">
                      {/* 6 базовых пресетов */}
                      <div className="flex items-center gap-2 sm:gap-2.5">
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

                  {/* Optional PIN Protection */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Защитить PIN-кодом</span>
                      </label>
                      <span className="text-[10px] text-[var(--text-muted)] opacity-70 font-normal normal-case">
                        опционально
                      </span>
                    </div>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={newTripPin}
                      onChange={(e) => setNewTripPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="4–8 цифр для приватного доступа"
                      className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-left font-mono text-base font-semibold tracking-[0.18em] text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                    />
                    <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-snug">
                      Если задать PIN, попутчикам потребуется ввести его один раз для присоединения.
                    </p>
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
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Код поездки
                      </label>
                      <span className="text-[10px] text-[var(--text-muted)] opacity-70 font-normal normal-case">
                        6 символов
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={joinInputRef}
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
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

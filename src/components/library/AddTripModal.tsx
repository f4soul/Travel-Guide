import React, { useState, useRef, useEffect } from 'react';
import { Loader2, Upload, FileText, Compass, KeyRound, Clock } from 'lucide-react';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useLibraryStore, TripMeta } from '../../store/useLibraryStore';
import { useUiStore } from '../../store/useUiStore';
import { showToast } from '../../lib/toast';
import { Modal } from '../ui/Modal';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { TripPinModal } from '../modals/TripPinModal';
import { auth } from '../../lib/firebase';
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
}

export const AddTripModal: React.FC<AddTripModalProps> = ({
  isOpen = true,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [newTripPin, setNewTripPin] = useState('');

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

  // Protected trip PIN prompt
  const [pinRequiredTrip, setPinRequiredTrip] = useState<{ code: string; meta: TripMeta } | null>(null);

  const { libraryCode, userName, userUid, setTripCode } = useAppStore();
  const [isUploading, setIsUploading] = useState(false);
  const { uploadGuideContent, addTripToLibrary, fetchTripMeta } = useLibraryStore();

  const presets = [
    { light: '#FF6B6B', dark: '#FF5252' },
    { light: '#4ECDC4', dark: '#45B7D1' },
    { light: '#45B7D1', dark: '#2B8CBE' },
    { light: '#96CEB4', dark: '#6B8E23' },
    { light: '#FFEEAD', dark: '#FFD700' },
    { light: '#D4A5A5', dark: '#BC8F8F' }
  ];
  const [accentColors, setAccentColors] = useState(presets[0]);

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
    // Auto-extract H1
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const h1Match = text.match(/^#\s+(.+)$/m);
      if (h1Match && h1Match[1]) {
        setTitle(h1Match[1].trim());
      } else {
        setTitle(selected.name.replace('.md', ''));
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
      setIsUploading(true);

      try {
        const text = await file.text();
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
        setIsUploading(false);
      }
    } else {
      if (cooldown > 0) {
        showToast(`Слишком много попыток. Подождите ${cooldown} сек.`);
        return;
      }
      if (!joinCode.trim() || !libraryCode) return;
      const code = joinCode.trim().toUpperCase();
      setIsUploading(true);

      try {
        const meta = await fetchTripMeta(code);
        if (!meta) {
          const waitSec = recordFailedAttempt('join_trip', 3, 30);
          if (waitSec > 0) setCooldown(waitSec);
          showToast(waitSec > 0 ? 'Слишком много попыток. Подождите 30 сек.' : 'Поездка с таким кодом не найдена.');
          setIsUploading(false);
          return;
        }

        const currentUid = userUid || auth.currentUser?.uid;
        const isOwner = meta.ownerUid && meta.ownerUid === currentUid;

        // Check if trip is locked by owner
        if (meta.isLocked && !isOwner) {
          const waitSec = recordFailedAttempt('join_trip', 3, 30);
          if (waitSec > 0) setCooldown(waitSec);
          showToast('Поездка закрыта создателем для новых участников.');
          setIsUploading(false);
          return;
        }

        // Check if trip is protected by PIN
        if ((meta.hasPin || meta.pinHash) && !isOwner && !isTripUnlocked(code)) {
          setPinRequiredTrip({ code, meta });
          setIsUploading(false);
          return;
        }

        await proceedJoin(code, meta);
      } catch (e) {
        console.warn(e);
        showToast('Ошибка подключения к поездке.');
      } finally {
        setIsUploading(false);
      }
    }
  };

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
        className="min-h-[44px] px-5 py-2.5 bg-[var(--surface-color)] text-[var(--text-color)] font-medium rounded-xl border border-[var(--border-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer disabled:opacity-50 text-sm sm:text-base flex items-center justify-center"
      >
        Отмена
      </button>
      <button
        type="submit"
        disabled={isSubmitDisabled}
        className="min-h-[44px] px-6 py-2.5 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center gap-2 hover:opacity-90 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm text-sm sm:text-base"
      >
        {isUploading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Сохранение...</span>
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
      animateHeight
    >
      <div className="flex flex-col">
        {/* Tab Switcher */}
        <SegmentedTabs
          className="mb-6"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: 'create', label: 'Новая' },
            { value: 'join', label: 'По коду' },
          ]}
        />

        {activeTab === 'create' ? (
          <div className="flex flex-col gap-4">
            {/* File Upload Dropzone */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Файл путеводителя (.md)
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
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) processFile(dropped);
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
                      {isDragging ? 'Отпустите файл здесь' : 'Перетащите или выберите .md файл'}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Формат Markdown (.md)
                    </p>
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
            </div>

            {/* Title Field */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Название поездки
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Например: Италия 2026"
                autoCapitalize="sentences"
                enterKeyHint="next"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
              />
            </div>

            {/* Subtitle Field */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Подзаголовок (опционально)
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Например: Рим, Флоренция, Венеция"
                autoCapitalize="sentences"
                enterKeyHint="done"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors"
              />
            </div>

            {/* Accent Color Presets */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Цветовой акцент
              </label>
              <div className="flex items-center gap-3 py-1">
                {presets.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setAccentColors(preset)}
                    className={`w-9 h-9 rounded-full border-2 transition-all cursor-pointer ${
                      accentColors.light === preset.light
                        ? 'scale-110 border-[var(--text-color)] shadow-md ring-2 ring-[var(--accent-color)]/20'
                        : 'border-transparent hover:scale-105 opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: preset.light }}
                    aria-label={`Цветовой пресет ${i + 1}`}
                  />
                ))}
              </div>
            </div>

            {/* Optional PIN Protection */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Защитить PIN-кодом (опционально)</span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={newTripPin}
                onChange={(e) => setNewTripPin(e.target.value)}
                placeholder="4–8 цифр для приватного доступа"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] font-mono tracking-widest text-sm transition-colors"
              />
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-normal">
                Если задать PIN, попутчикам потребуется ввести его один раз для присоединения.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {cooldown > 0 && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl text-xs flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <span>Слишком много попыток. Повторный ввод доступен через {cooldown} сек.</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Код поездки (6 символов)
              </label>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                required
                disabled={cooldown > 0}
                minLength={6}
                maxLength={6}
                placeholder="Например: ABC123"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck="false"
                enterKeyHint="done"
                className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] uppercase font-mono tracking-widest text-center text-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>

            <div className="p-4 bg-[var(--highlight-bg)] border border-[var(--border-color)] rounded-2xl text-xs text-[var(--text-muted)] leading-relaxed">
              Код поездки вам может передать автор или попутчик через кнопку «Поделиться». После подключения путеводитель появится в вашей библиотеке со всеми совместными заметками.
            </div>
          </div>
        )}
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

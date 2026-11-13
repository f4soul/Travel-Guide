import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, Lock, Unlock, KeyRound, Users, Trash2, RefreshCw, Copy, Check } from 'lucide-react';
import { doc, collection, getDocs, deleteDoc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { Modal } from '../ui/Modal';
import { AnimateHeight } from '../ui/AnimateHeight';
import { TripMeta, useLibraryStore, isTripOwnerByMeta } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { showToast } from '../../lib/toast';
import { vibrate } from '../../lib/haptics';
import { statusFlip } from '../../lib/motionPresets';
import { generateSecureCode, hashTripPin } from '../../lib/security';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { TravelerAvatar } from '../common/TravelerAvatar';
import { resolveUserPhotoUrl } from '../../lib/authSync';
import { AuthorDoc, authorsCacheByTrip } from '../../lib/authorsCache';
import { type TripInfo } from '../../lib/tripInfo';

interface TripSecurityModalProps {
  isOpen: boolean;
  tripCode: string;
  tripMeta: TripMeta;
  onClose: () => void;
  onCodeRotated?: (newCode: string, newMeta: TripMeta, migratedInfo: TripInfo | null) => void;
}

export const TripSecurityModal: React.FC<TripSecurityModalProps> = ({
  isOpen,
  tripCode,
  tripMeta,
  onClose,
  onCodeRotated,
}) => {
  const { userUid, linkedUids, userName, userPhotoUrl, userAvatarPreset, libraryCode } = useAppStore();
  const currentUid = auth.currentUser?.uid || userUid;
  const effectiveUserPhotoUrl = userPhotoUrl || resolveUserPhotoUrl(auth.currentUser);

  // Robust Trip Owner check across legacy and linked guest/account devices
  const isTripOwner = isTripOwnerByMeta(tripMeta, currentUid, linkedUids, userName);

  const [isLocked, setIsLocked] = useState<boolean>(!!tripMeta.isLocked);
  const [hasPin, setHasPin] = useState<boolean>(!!tripMeta.hasPin || !!tripMeta.pinHash);
  const [pinInput, setPinInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  // Authors / Participants with zero-lag cache
  const [authors, setAuthors] = useState<AuthorDoc[]>(() => authorsCacheByTrip.get(tripCode) || []);
  const [isLoadingAuthors, setIsLoadingAuthors] = useState<boolean>(() => !authorsCacheByTrip.has(tripCode));
  const [authorToDelete, setAuthorToDelete] = useState<AuthorDoc | null>(null);

  // Rotation confirmation
  const [showRotateConfirm, setShowRotateConfirm] = useState(false);
  const [isRotating, setIsRotating] = useState(false);

  const { updateTripMeta, applyRemoteTripMetaUpdate, rotateTripCode } = useLibraryStore();

  useEffect(() => {
    setIsLocked(!!tripMeta.isLocked);
    setHasPin(!!tripMeta.hasPin || !!tripMeta.pinHash);
  }, [tripCode, tripMeta.isLocked, tripMeta.hasPin, tripMeta.pinHash]);

  // Live-синхронизация метаданных поездки (meta/info) пока открыто окно Безопасности
  useEffect(() => {
    if (!isOpen || !tripCode) return;
    const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
    const unsub = onSnapshot(
      infoRef,
      (snap) => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        const remoteMeta = snap.data() as TripMeta;
        applyRemoteTripMetaUpdate(tripCode, remoteMeta);
      },
      () => {
        // ignore listener errors
      }
    );
    return () => unsub();
  }, [isOpen, tripCode, applyRemoteTripMetaUpdate]);

  const isAuthorCurrent = (author: AuthorDoc): boolean => {
    const myUids = new Set([currentUid, ...(linkedUids || [])].filter(Boolean));
    if (author.uids && author.uids.some((id) => myUids.has(id))) return true;
    if (userName && author.name.trim().toLowerCase() === userName.trim().toLowerCase()) return true;
    if (userName && author.key.trim().toLowerCase() === userName.trim().toLowerCase()) return true;
    return false;
  };

  const checkIsAuthorOwner = (author: AuthorDoc): boolean => {
    const ownerSet = new Set(
      [tripMeta.ownerUid, tripMeta.authorId, ...(tripMeta.ownerUids || [])].filter(Boolean)
    );
    if (ownerSet.size > 0 && author.uids?.some((id) => ownerSet.has(id))) return true;
    if (tripMeta.author && (
      author.name.trim().toLowerCase() === tripMeta.author.trim().toLowerCase() ||
      author.key.trim().toLowerCase() === tripMeta.author.trim().toLowerCase()
    )) return true;
    if (isTripOwner && isAuthorCurrent(author)) return true;
    return false;
  };

  // Self-heal ownerUid and ownerUids across linked devices
  useEffect(() => {
    if (!isOpen || !tripCode || !isTripOwner || !currentUid) return;
    const mergedOwnerUids = Array.from(
      new Set(
        [
          currentUid,
          ...(linkedUids || []),
          ...(tripMeta.ownerUid ? [tripMeta.ownerUid] : []),
          ...(tripMeta.authorId ? [tripMeta.authorId] : []),
          ...(tripMeta.ownerUids || []),
        ].filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );
    const existingOwnerUids = tripMeta.ownerUids || [];
    const needsHeal =
      !tripMeta.ownerUid ||
      mergedOwnerUids.some((id) => !existingOwnerUids.includes(id));

    if (needsHeal) {
      updateTripMeta(tripCode, {
        ownerUid: tripMeta.ownerUid || currentUid,
        authorId: tripMeta.authorId || currentUid,
        ownerUids: mergedOwnerUids,
      }).catch((e) => {
        console.warn('Failed to self-heal trip ownerUids:', e);
      });
    }
  }, [isOpen, tripCode, isTripOwner, currentUid, linkedUids, tripMeta.ownerUid, tripMeta.authorId, tripMeta.ownerUids, updateTripMeta]);

  useEffect(() => {
    if (!isOpen || !tripCode) return;
    let isMounted = true;

    const cached = authorsCacheByTrip.get(tripCode);
    if (cached) {
      setAuthors(cached);
      setIsLoadingAuthors(false);
    } else {
      setIsLoadingAuthors(true);
    }

    const loadAuthors = async () => {
      try {
        const snap = await getDocs(collection(db, 'trips', tripCode, 'authors'));
        if (!isMounted) return;
        const list: AuthorDoc[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            key: d.id,
            name: data.name || d.id,
            color: data.color,
            uids: data.uids || [],
            photoUrl: data.photoUrl || null,
            avatarPreset: data.avatarPreset || null,
          };
        });

        // Ensure current user as trip owner appears in the list if not registered yet
        if (isTripOwner && userName && !list.some((a) => isAuthorCurrent(a))) {
          list.unshift({
            key: userName.toLowerCase(),
            name: userName,
            color: useAppStore.getState().userColor || undefined,
            uids: currentUid ? [currentUid] : [],
            photoUrl: effectiveUserPhotoUrl,
            avatarPreset: userAvatarPreset,
          });
        }

        authorsCacheByTrip.set(tripCode, list);
        setAuthors(list);
      } catch (e) {
        console.warn('Failed to load authors:', e);
      } finally {
        if (isMounted) setIsLoadingAuthors(false);
      }
    };

    loadAuthors();
    return () => {
      isMounted = false;
    };
  }, [isOpen, tripCode, isTripOwner, userName, currentUid, effectiveUserPhotoUrl, userAvatarPreset]);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(tripCode);
    setCopied(true);
    showToast('Код поездки скопирован');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleLock = async () => {
    if (!isTripOwner) {
      showToast('Только создатель поездки может менять настройки доступа');
      return;
    }
    vibrate(8);
    const nextLocked = !isLocked;
    setIsLocked(nextLocked);
    showToast(nextLocked ? 'Поездка закрыта для новых участников' : 'Доступ к поездке открыт');
    try {
      await updateTripMeta(tripCode, { isLocked: nextLocked });
    } catch {
      setIsLocked(!nextLocked);
      showToast('Ошибка сохранения настройки');
    }
  };

  const handleSavePin = async () => {
    if (!isTripOwner) return;
    if (!pinInput.trim()) {
      showToast('Введите PIN-код');
      return;
    }
    if (pinInput.trim().length < 4) {
      showToast('PIN-код должен быть не менее 4 символов');
      return;
    }

    vibrate(8);
    setIsSaving(true);
    try {
      const pinHash = await hashTripPin(pinInput.trim(), tripCode);
      setHasPin(true);
      setPinInput('');
      showToast('PIN-код успешно установлен');
      await updateTripMeta(tripCode, {
        hasPin: true,
        pinHash,
      });
    } catch {
      setHasPin(false);
      showToast('Ошибка установки PIN-кода');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemovePin = async () => {
    if (!isTripOwner) return;
    vibrate(8);
    setIsSaving(true);
    setHasPin(false);
    setPinInput('');
    showToast('PIN-код удален');
    try {
      await updateTripMeta(tripCode, {
        hasPin: false,
        pinHash: null,
      });
    } catch {
      setHasPin(true);
      showToast('Ошибка удаления PIN-кода');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAuthor = async () => {
    if (!authorToDelete || !isTripOwner) return;
    try {
      await deleteDoc(doc(db, 'trips', tripCode, 'authors', authorToDelete.key));
      setAuthors((prev) => {
        const next = prev.filter((a) => a.key !== authorToDelete.key);
        authorsCacheByTrip.set(tripCode, next);
        return next;
      });
      showToast(`Участник «${authorToDelete.name}» исключен`);
    } catch {
      showToast('Ошибка удаления участника');
    } finally {
      setAuthorToDelete(null);
    }
  };

  const handleRotateCode = async () => {
    if (!isTripOwner || !libraryCode) return;
    setIsRotating(true);
    try {
      const newCode = generateSecureCode(6);

      const newMeta: TripMeta = {
        ...tripMeta,
        ownerUid: currentUid,
        isLocked,
      };

      // PIN-хеш привязан к соли кода поездки: если введён новый PIN — перехешируем,
      // иначе сбрасываем PIN, чтобы пользователь мог сразу задать новый в открытом окне Безопасности
      const hadPinBefore = hasPin;
      if (pinInput.trim().length >= 4) {
        newMeta.hasPin = true;
        newMeta.pinHash = await hashTripPin(pinInput.trim(), newCode);
        setHasPin(true);
        setPinInput('');
      } else if (hasPin) {
        newMeta.hasPin = false;
        newMeta.pinHash = null;
        setHasPin(false);
      }

      const migratedInfo = await rotateTripCode(libraryCode, tripCode, newCode, newMeta, authors);

      onCodeRotated?.(newCode, newMeta, migratedInfo);
      showToast(
        hadPinBefore && !newMeta.hasPin
          ? `Код обновлён на ${newCode}. При необходимости задайте новый PIN`
          : `Код поездки успешно обновлён на ${newCode}`
      );
    } catch (e) {
      console.error(e);
      showToast('Ошибка при обновлении кода поездки');
    } finally {
      setIsRotating(false);
      setShowRotateConfirm(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        preventBackdropClose={isSaving || isRotating}
        maxWidth="lg"
        title="Безопасность и доступ"
        subtitle={tripMeta.title || `Поездка ${tripCode}`}
        icon={<Shield className="w-5 h-5" />}
      >
        <AnimateHeight>
          <div className="flex flex-col gap-4">
            {/* Section 1: Trip Code & Sharing Passport Block */}
            <div className="p-3.5 sm:p-4 bg-[var(--highlight-bg)] border border-[var(--border-color)] rounded-2xl flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-1">
                    Текущий код поездки
                  </span>
                  <span className="font-mono text-2xl sm:text-[26px] font-bold tracking-[0.18em] text-[var(--accent-color)] leading-none block">
                    {tripCode}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    {isLocked ? (
                      <motion.span
                        key="badge-locked"
                        {...statusFlip}
                        className="inline-flex items-center justify-center gap-1.5 h-6 px-2.5 rounded-full bg-amber-500/12 border border-amber-500/25 text-amber-600 dark:text-amber-400 text-xs font-semibold leading-none box-border select-none"
                      >
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span className="leading-none translate-y-[-0.5px]">Вход закрыт</span>
                      </motion.span>
                    ) : hasPin ? (
                      <motion.span
                        key="badge-pin"
                        {...statusFlip}
                        className="inline-flex items-center justify-center gap-1.5 h-6 px-2.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-xs font-semibold leading-none box-border select-none"
                      >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        <span className="leading-none translate-y-[-0.5px]">По PIN-коду</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key="badge-open"
                        {...statusFlip}
                        className="inline-flex items-center justify-center gap-1.5 h-6 px-2.5 rounded-full bg-[var(--surface-color)]/80 border border-[var(--border-color)] text-[var(--text-muted)] text-xs font-medium leading-none box-border select-none"
                      >
                        <Unlock className="w-3.5 h-3.5 shrink-0" />
                        <span className="leading-none translate-y-[-0.5px]">Открыта</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <div className={`grid gap-2.5 ${isTripOwner ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="h-[42px] px-3.5 bg-[var(--surface-color)] hover:bg-[var(--border-color)] text-[var(--text-color)] text-sm font-semibold rounded-xl border border-[var(--border-color)] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-2xs box-border whitespace-nowrap"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                  )}
                  <span className="truncate">{copied ? 'Скопировано' : 'Скопировать'}</span>
                </button>

                {isTripOwner && (
                  <button
                    type="button"
                    onClick={() => setShowRotateConfirm(true)}
                    className="h-[42px] px-3.5 bg-[var(--surface-color)] hover:bg-amber-500/10 hover:border-amber-500/30 text-[var(--text-color)] text-sm font-semibold rounded-xl border border-[var(--border-color)] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-2xs box-border whitespace-nowrap"
                    title="Сменить код, если старый скомпрометирован"
                  >
                    <RefreshCw className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="truncate">Сменить код</span>
                  </button>
                )}
              </div>
            </div>

            {/* Section 2: Access Lock & PIN Controls (Unified Settings Group) */}
            {isTripOwner && (
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5 block">
                  Параметры защиты
                </span>

                <div className="bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl divide-y divide-[var(--border-color)] overflow-hidden">
                  {/* Row 1: Lock Toggle (Full-row touch area for effortless mobile toggling) */}
                  <div
                    onClick={() => void handleToggleLock()}
                    className="p-3.5 flex items-center justify-between gap-3.5 cursor-pointer select-none hover:bg-[var(--highlight-bg)]/35 active:bg-[var(--highlight-bg)]/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                          isLocked
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                            : 'bg-[var(--highlight-bg)] text-[var(--text-muted)] border-[var(--border-color)]'
                        }`}
                      >
                        {isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-[var(--text-color)] m-0 leading-snug">
                          Закрыть для новых участников
                        </h4>
                        <p className="hidden sm:block text-xs text-[var(--text-muted)] mt-0.5 m-0 leading-snug">
                          {isLocked
                            ? 'Подключение новых людей заблокировано'
                            : 'Любой с кодом или ссылкой может войти'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isLocked}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleLock();
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer border-none shrink-0 ${
                        isLocked ? 'bg-[var(--accent-color)]' : 'bg-[var(--border-color)]'
                      }`}
                      aria-label="Переключить блокировку"
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow-sm transform transition-transform absolute top-1 ${
                          isLocked ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Row 2: PIN Code Protection */}
                  <div className="p-3.5 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                            hasPin
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                              : 'bg-[var(--highlight-bg)] text-[var(--text-muted)] border-[var(--border-color)]'
                          }`}
                        >
                          <KeyRound className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-[var(--text-color)] m-0 leading-snug">
                            Защита PIN-кодом
                          </h4>
                          <p className="hidden sm:block text-xs text-[var(--text-muted)] mt-0.5 m-0 leading-snug">
                            {hasPin
                              ? 'Для входа требуется ввод PIN-кода'
                              : 'Дополнительный пароль при подключении'}
                          </p>
                        </div>
                      </div>

                      {hasPin && (
                        <button
                          type="button"
                          onClick={handleRemovePin}
                          disabled={isSaving}
                          className="shrink-0 h-8 px-3 text-xs font-semibold text-red-500 hover:text-red-600 bg-red-500/10 hover:bg-red-500/15 border border-red-500/20 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Снять PIN
                        </button>
                      )}
                    </div>

                    {!hasPin && (
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          placeholder="PIN (4–8 цифр)"
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
                          className="min-w-0 flex-1 h-[42px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-left font-mono text-sm font-semibold tracking-[0.15em] uppercase text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                        />
                        <button
                          type="button"
                          onClick={handleSavePin}
                          disabled={isSaving || pinInput.trim().length < 4}
                          className="shrink-0 h-[42px] px-4 bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer border-none shadow-2xs flex items-center justify-center whitespace-nowrap box-border"
                        >
                          {isSaving ? 'Сохранение...' : 'Установить'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Section 3: Participants list with Zero-Jump rendering */}
            <div className="flex flex-col">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Участники</span>
                </span>
                <span className="nomadic-count-badge bg-[var(--highlight-bg)] text-[var(--text-muted)] border border-[var(--border-color)]/70">
                  <span>{authors.length}</span>
                </span>
              </div>

              {isLoadingAuthors && authors.length === 0 ? (
                <div className="bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl divide-y divide-[var(--border-color)] overflow-hidden">
                  {[1, 2].map((i) => (
                    <div key={i} className="px-3.5 py-2.5 flex items-center justify-between gap-3 animate-pulse">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[var(--border-color)]/60 shrink-0" />
                        <div className="h-4 bg-[var(--border-color)]/60 rounded-md w-28" />
                      </div>
                      <div className="h-3 bg-[var(--border-color)]/40 rounded-md w-16" />
                    </div>
                  ))}
                </div>
              ) : authors.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl">
                  Пока никто не подключился к этой поездке
                </div>
              ) : (
                <div className="bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl divide-y divide-[var(--border-color)] overflow-hidden max-h-[220px] overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {authors.map((author) => {
                    const isCurrent = isAuthorCurrent(author);
                    const isAuthorCreator = checkIsAuthorOwner(author);
                    const displayPhoto = isCurrent ? effectiveUserPhotoUrl : author.photoUrl;
                    const displayPreset = isCurrent ? (userAvatarPreset ?? null) : author.avatarPreset;
                    const avatarSeed = isCurrent ? (currentUid || userName || 'nomad') : (author.uids?.[0] || author.key || author.name);

                    return (
                      <div
                        key={author.key}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--highlight-bg)]/50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <TravelerAvatar
                              photoUrl={displayPhoto}
                              preset={displayPreset}
                              seed={avatarSeed}
                              className="w-8 h-8 shadow-2xs"
                              roundedClassName="rounded-full"
                              alt={author.name}
                            />
                            {isCurrent && (
                              <span
                                className="absolute -top-1 -right-2.5 px-1.5 py-[1px] rounded-full bg-[color-mix(in_srgb,var(--highlight-bg)_82%,var(--surface-color))] backdrop-blur-md text-[var(--accent-color)] border border-[var(--accent-color)]/35 text-[8px] font-bold uppercase tracking-wider shadow-xs ring-1 ring-[var(--surface-color)] select-none pointer-events-none leading-none inline-flex items-center justify-center"
                                title="Вы"
                              >
                                <span className="leading-none translate-y-[-0.5px]">Вы</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                            <span className="text-sm font-semibold text-[var(--text-color)] truncate leading-snug">
                              {author.name}
                            </span>
                            {isAuthorCreator ? (
                              <span className="shrink-0 px-2 py-0.5 rounded-md bg-[var(--highlight-bg)] text-[var(--accent-color)] border border-[var(--accent-color)]/20 text-[10px] font-semibold uppercase tracking-wider">
                                Создатель
                              </span>
                            ) : (
                              <span className="shrink-0 text-xs text-[var(--text-muted)]">
                                Участник
                              </span>
                            )}
                          </div>
                        </div>

                        {isTripOwner && !isAuthorCreator && !isCurrent ? (
                          <button
                            type="button"
                            onClick={() => setAuthorToDelete(author)}
                            className="w-8 h-8 flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-colors cursor-pointer border border-transparent hover:border-red-500/20 bg-transparent shrink-0"
                            title="Исключить участника"
                            aria-label={`Исключить ${author.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <div className="w-8 h-8 shrink-0 pointer-events-none" aria-hidden="true" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </AnimateHeight>
      </Modal>

      {/* Delete author confirmation */}
      <ConfirmDialog
        isOpen={!!authorToDelete}
        title="Исключить участника?"
        description={`Пользователь «${authorToDelete?.name}» потеряет доступ к поездке и не сможет оставлять заметки.`}
        confirmText="Исключить"
        cancelText="Отмена"
        variant="danger"
        onConfirm={handleDeleteAuthor}
        onClose={() => setAuthorToDelete(null)}
      />

      {/* Rotate code confirmation */}
      <ConfirmDialog
        isOpen={showRotateConfirm}
        title="Сгенерировать новый код?"
        description="Все данные поездки (гид, заметки, закладки) будут перенесены на новый код. Старый код перестанет действовать. Друзьям нужно будет передать новый код."
        confirmText={isRotating ? 'Обновление...' : 'Сменить код'}
        cancelText="Отмена"
        variant="warning"
        isLoading={isRotating}
        onConfirm={handleRotateCode}
        onClose={() => setShowRotateConfirm(false)}
      />
    </>
  );
};

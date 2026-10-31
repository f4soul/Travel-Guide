import React, { useState, useEffect } from 'react';
import { Shield, Lock, Unlock, KeyRound, Users, Trash2, RefreshCw, Copy, Check, Loader2 } from 'lucide-react';
import { doc, collection, getDocs, deleteDoc, setDoc } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { Modal } from '../ui/Modal';
import { AnimateHeight } from '../ui/AnimateHeight';
import { TripMeta, useLibraryStore } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { showToast } from '../../lib/toast';
import { generateSecureCode, hashTripPin } from '../../lib/security';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface TripSecurityModalProps {
  isOpen: boolean;
  tripCode: string;
  tripMeta: TripMeta;
  onClose: () => void;
  onCodeRotated?: (newCode: string) => void;
}

interface AuthorDoc {
  key: string;
  name: string;
  color?: string;
  uids?: string[];
}

export const TripSecurityModal: React.FC<TripSecurityModalProps> = ({
  isOpen,
  tripCode,
  tripMeta,
  onClose,
  onCodeRotated,
}) => {
  const currentUid = auth.currentUser?.uid || useAppStore.getState().userUid;
  const isOwner = !tripMeta.ownerUid || tripMeta.ownerUid === currentUid;

  const [isLocked, setIsLocked] = useState<boolean>(!!tripMeta.isLocked);
  const [hasPin, setHasPin] = useState<boolean>(!!tripMeta.hasPin || !!tripMeta.pinHash);
  const [pinInput, setPinInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  // Authors / Participants
  const [authors, setAuthors] = useState<AuthorDoc[]>([]);
  const [isLoadingAuthors, setIsLoadingAuthors] = useState(true);
  const [authorToDelete, setAuthorToDelete] = useState<AuthorDoc | null>(null);

  // Rotation confirmation
  const [showRotateConfirm, setShowRotateConfirm] = useState(false);
  const [isRotating, setIsRotating] = useState(false);

  const { updateTripMeta, addTripToLibrary, removeTripFromLibrary } = useLibraryStore();
  const { libraryCode, setTripCode } = useAppStore();

  useEffect(() => {
    if (!isOpen || !tripCode) return;
    let isMounted = true;

    const loadAuthors = async () => {
      setIsLoadingAuthors(true);
      try {
        const snap = await getDocs(collection(db, 'trips', tripCode, 'authors'));
        if (!isMounted) return;
        const list: AuthorDoc[] = snap.docs.map((d) => ({
          key: d.id,
          name: d.data().name || d.id,
          color: d.data().color,
          uids: d.data().uids || [],
        }));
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
  }, [isOpen, tripCode]);

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(tripCode);
    setCopied(true);
    showToast('Код поездки скопирован');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleLock = async () => {
    if (!isOwner) {
      showToast('Только создатель поездки может менять настройки доступа');
      return;
    }
    const nextLocked = !isLocked;
    setIsLocked(nextLocked);
    try {
      await updateTripMeta(tripCode, { isLocked: nextLocked });
      showToast(nextLocked ? 'Поездка закрыта для новых участников' : 'Доступ к поездке открыт');
    } catch {
      setIsLocked(!nextLocked);
      showToast('Ошибка сохранения настройки');
    }
  };

  const handleSavePin = async () => {
    if (!isOwner) return;
    if (!pinInput.trim()) {
      showToast('Введите PIN-код');
      return;
    }
    if (pinInput.trim().length < 4) {
      showToast('PIN-код должен быть не менее 4 символов');
      return;
    }

    setIsSaving(true);
    try {
      const pinHash = await hashTripPin(pinInput.trim(), tripCode);
      await updateTripMeta(tripCode, {
        hasPin: true,
        pinHash,
      });
      setHasPin(true);
      setPinInput('');
      showToast('PIN-код успешно установлен');
    } catch {
      showToast('Ошибка установки PIN-кода');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemovePin = async () => {
    if (!isOwner) return;
    setIsSaving(true);
    try {
      await updateTripMeta(tripCode, {
        hasPin: false,
        pinHash: null,
      });
      setHasPin(false);
      setPinInput('');
      showToast('PIN-код удален');
    } catch {
      showToast('Ошибка удаления PIN-кода');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAuthor = async () => {
    if (!authorToDelete || !isOwner) return;
    try {
      await deleteDoc(doc(db, 'trips', tripCode, 'authors', authorToDelete.key));
      setAuthors((prev) => prev.filter((a) => a.key !== authorToDelete.key));
      showToast(`Участник «${authorToDelete.name}» исключен`);
    } catch {
      showToast('Ошибка удаления участника');
    } finally {
      setAuthorToDelete(null);
    }
  };

  const handleRotateCode = async () => {
    if (!isOwner || !libraryCode) return;
    setIsRotating(true);
    try {
      const newCode = generateSecureCode(6);

      // 1. Copy meta/info
      const newMeta: TripMeta = {
        ...tripMeta,
        ownerUid: currentUid,
      };
      // If PIN is active, re-hash it for newCode
      if (tripMeta.hasPin && pinInput) {
        newMeta.pinHash = await hashTripPin(pinInput, newCode);
      }

      await setDoc(doc(db, 'trips', newCode, 'meta', 'info'), newMeta);

      // 2. Copy authors
      for (const a of authors) {
        await setDoc(doc(db, 'trips', newCode, 'authors', a.key), {
          name: a.name,
          color: a.color,
          uids: a.uids || [],
        });
      }

      // 3. Copy guideContent
      const guideDocs = await getDocs(collection(db, 'trips', tripCode, 'guideContent'));
      for (const gDoc of guideDocs.docs) {
        await setDoc(doc(db, 'trips', newCode, 'guideContent', gDoc.id), gDoc.data());
      }

      // 4. Copy notes
      const notesDocs = await getDocs(collection(db, 'trips', tripCode, 'notes'));
      for (const nDoc of notesDocs.docs) {
        await setDoc(doc(db, 'trips', newCode, 'notes', nDoc.id), nDoc.data());
      }

      // 5. Copy bookmarks
      const bDocs = await getDocs(collection(db, 'trips', tripCode, 'bookmarks'));
      for (const bDoc of bDocs.docs) {
        await setDoc(doc(db, 'trips', newCode, 'bookmarks', bDoc.id), bDoc.data());
      }

      // 6. Update user's library
      await addTripToLibrary(libraryCode, newCode, newMeta);
      await removeTripFromLibrary(libraryCode, tripCode);

      // 7. Mark old trip as revoked
      await setDoc(
        doc(db, 'trips', tripCode, 'meta', 'info'),
        { isLocked: true, isRevoked: true, replacedBy: newCode },
        { merge: true }
      );

      setTripCode(newCode);
      showToast(`Код поездки успешно обновлен на ${newCode}`);
      onCodeRotated?.(newCode);
      onClose();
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

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  {isLocked ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/25 text-amber-600 dark:text-amber-400 text-xs font-semibold">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Вход закрыт</span>
                    </span>
                  ) : hasPin ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>По PIN-коду</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface-color)]/80 border border-[var(--border-color)] text-[var(--text-muted)] text-xs font-medium">
                      <Unlock className="w-3.5 h-3.5 shrink-0" />
                      <span>Открыта</span>
                    </span>
                  )}
                </div>
              </div>

              <div className={`grid gap-2.5 ${isOwner ? 'grid-cols-2' : 'grid-cols-1'}`}>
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

                {isOwner && (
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
            {isOwner && (
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5 block">
                  Параметры защиты
                </span>

                <div className="bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl divide-y divide-[var(--border-color)] overflow-hidden">
                  {/* Row 1: Lock Toggle */}
                  <div className="p-3.5 flex items-center justify-between gap-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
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
                        <p className="text-xs text-[var(--text-muted)] mt-0.5 m-0 leading-snug">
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
                      onClick={handleToggleLock}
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
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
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
                          <p className="text-xs text-[var(--text-muted)] mt-0.5 m-0 leading-snug">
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
                          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Установить'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Section 3: Participants list */}
            <div className="flex flex-col">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Участники</span>
                </span>
                <span className="text-[11px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-md bg-[var(--highlight-bg)] text-[var(--text-muted)]">
                  {authors.length}
                </span>
              </div>

              {isLoadingAuthors ? (
                <div className="py-6 flex items-center justify-center text-[var(--text-muted)] bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : authors.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl">
                  Пока никто не подключился к этой поездке
                </div>
              ) : (
                <div className="bg-[var(--bg-color)]/60 border border-[var(--border-color)] rounded-2xl divide-y divide-[var(--border-color)] overflow-hidden max-h-[210px] overflow-y-auto panel-content-scroll">
                  {authors.map((author) => {
                    const isAuthorOwner =
                      tripMeta.ownerUid && author.uids?.includes(tripMeta.ownerUid);
                    return (
                      <div
                        key={author.key}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--highlight-bg)]/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-white uppercase shrink-0 shadow-2xs"
                            style={{ backgroundColor: author.color || 'var(--accent-color)' }}
                          >
                            {author.name.charAt(0)}
                          </div>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-semibold text-[var(--text-color)] truncate leading-snug">
                              {author.name}
                            </span>
                            {isAuthorOwner ? (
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

                        {isOwner && !isAuthorOwner && (
                          <button
                            type="button"
                            onClick={() => setAuthorToDelete(author)}
                            className="w-8 h-8 flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-colors cursor-pointer border border-transparent hover:border-red-500/20 bg-transparent shrink-0"
                            title="Исключить участника"
                            aria-label={`Исключить ${author.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

import React, { useState, useEffect } from 'react';
import { Shield, Lock, Unlock, KeyRound, Users, Trash2, RefreshCw, Copy, Check, Loader2 } from 'lucide-react';
import { doc, collection, getDocs, deleteDoc, setDoc } from 'firebase/firestore';
import { db, auth } from '../../lib/firebase';
import { Modal } from '../ui/Modal';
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
        maxWidth="lg"
        title="Безопасность и доступ"
        subtitle={tripMeta.title || `Поездка ${tripCode}`}
        icon={<Shield className="w-5 h-5" />}
        animateHeight
      >
        <div className="flex flex-col gap-6 py-1">
          {/* Section 1: Trip Code & Sharing */}
          <div className="p-4 bg-[var(--highlight-bg)] border border-[var(--border-color)] rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block mb-1">
                Текущий код поездки
              </span>
              <span className="font-mono text-xl sm:text-2xl font-bold tracking-widest text-[var(--accent-color)]">
                {tripCode}
              </span>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex-1 sm:flex-none px-4 py-2 bg-[var(--surface-color)] hover:bg-[var(--border-color)] text-[var(--text-color)] text-xs sm:text-sm font-medium rounded-xl border border-[var(--border-color)] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Скопировано' : 'Скопировать'}</span>
              </button>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setShowRotateConfirm(true)}
                  className="flex-1 sm:flex-none px-4 py-2 bg-[var(--surface-color)] hover:bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs sm:text-sm font-medium rounded-xl border border-[var(--border-color)] transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  title="Сменить код, если старый скомпрометирован"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Сменить код</span>
                </button>
              )}
            </div>
          </div>

          {/* Section 2: Access Lock & PIN Controls */}
          {isOwner && (
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold text-[var(--text-color)] m-0">
                Параметры защиты
              </h3>

              {/* Lock Toggle */}
              <div className="p-4 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isLocked ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-[var(--highlight-bg)] text-[var(--text-muted)]'
                  }`}>
                    {isLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
                  </div>
                  <div>
                    <h4 className="text-sm font-medium text-[var(--text-color)] m-0">
                      Закрыть для новых участников
                    </h4>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 m-0">
                      {isLocked
                        ? 'Никто новый не сможет подключиться даже по коду'
                        : 'Любой с кодом или ссылкой может присоединиться'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleLock}
                  className={`w-12 h-7 rounded-full transition-colors relative cursor-pointer border-none shrink-0 ${
                    isLocked ? 'bg-[var(--accent-color)]' : 'bg-[var(--border-color)]'
                  }`}
                  aria-label="Переключить блокировку"
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-md transform transition-transform absolute top-1 ${
                      isLocked ? 'left-6' : 'left-1'
                    }`}
                  />
                </button>
              </div>

              {/* PIN Code Protection */}
              <div className="p-4 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 sm:gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      hasPin ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-[var(--highlight-bg)] text-[var(--text-muted)]'
                    }`}>
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-medium text-[var(--text-color)] m-0 truncate">
                        Защита PIN-кодом
                      </h4>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 m-0 truncate">
                        {hasPin
                          ? 'Для входа требуется ввод PIN-кода'
                          : 'PIN-код не установлен'}
                      </p>
                    </div>
                  </div>

                  {hasPin && (
                    <button
                      type="button"
                      onClick={handleRemovePin}
                      disabled={isSaving}
                      className="shrink-0 px-3 py-1.5 text-xs text-red-500 hover:text-red-600 bg-red-500/10 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer border-none font-medium whitespace-nowrap"
                    >
                      Снять PIN
                    </button>
                  )}
                </div>

                {!hasPin && (
                  <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-color)]/60">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      placeholder="Задайте PIN (4+ цифры)"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      className="min-w-0 flex-1 bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3 sm:px-3.5 py-2 text-xs sm:text-sm text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] font-mono tracking-widest placeholder:font-sans placeholder:tracking-normal placeholder:text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleSavePin}
                      disabled={isSaving || pinInput.trim().length < 4}
                      className="shrink-0 whitespace-nowrap px-3.5 sm:px-4 py-2 bg-[var(--accent-color)] text-white text-xs sm:text-sm font-medium rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer border-none shadow-xs flex items-center justify-center min-h-[38px]"
                    >
                      {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Установить'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Section 3: Participants list */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-color)] m-0 flex items-center gap-2">
                <Users className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Участники ({authors.length})</span>
              </h3>
            </div>

            {isLoadingAuthors ? (
              <div className="py-6 flex items-center justify-center text-[var(--text-muted)]">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : authors.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl">
                Пока никто не подключился к этой поездке
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {authors.map((author) => {
                  const isAuthorOwner = tripMeta.ownerUid && author.uids?.includes(tripMeta.ownerUid);
                  return (
                    <div
                      key={author.key}
                      className="p-3 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs text-white uppercase shrink-0"
                          style={{ backgroundColor: author.color || 'var(--accent-color)' }}
                        >
                          {author.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <span className="text-sm font-medium text-[var(--text-color)] truncate block">
                            {author.name}
                          </span>
                          {isAuthorOwner ? (
                            <span className="text-[10px] text-[var(--accent-color)] font-semibold uppercase tracking-wider">
                              Создатель
                            </span>
                          ) : (
                            <span className="text-[10px] text-[var(--text-muted)]">
                              Участник
                            </span>
                          )}
                        </div>
                      </div>

                      {isOwner && !isAuthorOwner && (
                        <button
                          type="button"
                          onClick={() => setAuthorToDelete(author)}
                          className="p-2 text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer border-none bg-transparent shrink-0"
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
      </Modal>

      {/* Delete author confirmation */}
      <ConfirmDialog
        isOpen={!!authorToDelete}
        title="Исключить участника?"
        description={`Пользователь «${authorToDelete?.name}» потеряет доступ к поездке и не сможет оставлять заметки.`}
        confirmLabel="Исключить"
        cancelLabel="Отмена"
        isDestructive
        onConfirm={handleDeleteAuthor}
        onClose={() => setAuthorToDelete(null)}
      />

      {/* Rotate code confirmation */}
      <ConfirmDialog
        isOpen={showRotateConfirm}
        title="Сгенерировать новый код?"
        description="Все данные поездки (гид, заметки, закладки) будут перенесены на новый код. Старый код перестанет действовать. Друзьям нужно будет передать новый код."
        confirmLabel={isRotating ? "Обновление..." : "Сменить код"}
        cancelLabel="Отмена"
        isLoading={isRotating}
        onConfirm={handleRotateCode}
        onClose={() => setShowRotateConfirm(false)}
      />
    </>
  );
};

import React, { useState, useEffect } from 'react';
import { Library, Loader2, Compass, ArrowRight, User, Users, AlertCircle, Lock, KeyRound } from 'lucide-react';
import { CompassLoader } from '../common/CompassLoader';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, signInAnonymously } from '../../lib/firebase';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useLibraryStore, TripMeta } from '../../store/useLibraryStore';
import { AddTripModal } from '../library/AddTripModal';
import { showToast } from '../../lib/toast';
import { Modal } from '../ui/Modal';
import { AnimateHeight } from '../ui/AnimateHeight';
import { generateSecureCode, verifyTripPin, markTripUnlocked } from '../../lib/security';
import { validateTravelerName } from '../../lib/nameGuard';
import { linkGuestLibraryAndUids } from '../../lib/authSync';

const generateLibraryCode = () => generateSecureCode(6);

interface LibrarySetupModalProps {
  onDismiss: () => void;
  pendingJoinCode?: string | null;
}

export const LibrarySetupModal = ({ onDismiss, pendingJoinCode }: LibrarySetupModalProps) => {
  // Steps: 'join_trip' | 'initial' | 'sync' | 'new' | 'add_trip'
  const [step, setStep] = useState<'join_trip' | 'initial' | 'sync' | 'new' | 'add_trip'>(() => {
    return pendingJoinCode ? 'join_trip' : 'initial';
  });
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);

  // Form State
  const [inputLibraryCode, setInputLibraryCode] = useState('');
  const [inputUserName, setInputUserName] = useState('');
  const [inputPin, setInputPin] = useState('');

  // Trip Invite State
  const [pendingTripMeta, setPendingTripMeta] = useState<TripMeta | null>(null);
  const [isCheckingTrip, setIsCheckingTrip] = useState<boolean>(!!pendingJoinCode);
  const [tripNotFound, setTripNotFound] = useState(false);
  const [isTripLocked, setIsTripLocked] = useState(false);

  // Store actions
  const { setLibraryCode, setUserName, setTripCode, userUid, setUserUid, setLinkedUids } = useAppStore();
  const { fetchTripMeta, addTripToLibrary, prefetchGuideContent } = useLibraryStore();

  useEffect(() => {
    if (!pendingJoinCode) return;

    let isMounted = true;
    setIsCheckingTrip(true);
    setTripNotFound(false);

    const loadMeta = async () => {
      try {
        const code = pendingJoinCode.toUpperCase();
        // Prefetch guide content concurrently with metadata in the background
        prefetchGuideContent(code).catch(() => {});
        const meta = await fetchTripMeta(code);
        if (!isMounted) return;
        if (meta) {
          if (meta.isLocked) {
            setIsTripLocked(true);
          }
          setPendingTripMeta(meta);
        } else {
          setTripNotFound(true);
        }
      } catch (err) {
        console.warn("Error fetching trip info for join link:", err);
        if (isMounted) setTripNotFound(true);
      } finally {
        if (isMounted) setIsCheckingTrip(false);
      }
    };

    loadMeta();
    return () => {
      isMounted = false;
    };
  }, [pendingJoinCode, fetchTripMeta]);

  // Handler for joining a trip directly from an invite link
  const handleJoinTripSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingJoinCode) return;
    const nameCheck = validateTravelerName(inputUserName);
    if (!nameCheck.valid) {
      setError(nameCheck.error || 'Укажите корректное имя');
      return;
    }
    const name = nameCheck.cleaned;

    setIsLoading(true);
    setError(null);

    try {
      const code = pendingJoinCode.toUpperCase();
      const meta = pendingTripMeta || await fetchTripMeta(code) || {};

      if (meta.isLocked) {
        setError('Создатель закрыл доступ к этой поездке для новых участников.');
        setIsLoading(false);
        return;
      }

      if (meta.hasPin || meta.pinHash) {
        if (!inputPin.trim()) {
          setError('Поездка защищена PIN-кодом. Пожалуйста, введите его.');
          setIsLoading(false);
          return;
        }
        const isValid = await verifyTripPin(inputPin.trim(), code, meta.pinHash || '');
        if (!isValid) {
          setError('Неверный PIN-код поездки.');
          setIsLoading(false);
          return;
        }
        markTripUnlocked(code);
      }

      // Ensure anonymous auth is resolved before creating library
      let currentUid = userUid || auth.currentUser?.uid;
      if (!currentUid) {
        try {
          const cred = await signInAnonymously(auth);
          currentUid = cred.user.uid;
          setUserUid(currentUid);
        } catch (e) {
          console.warn("Auth initialization error during join:", e);
        }
      }

      // 1. Create personal library with owner metadata and linkedUids
      const newLibCode = generateLibraryCode();
      const libraryRef = doc(db, 'libraries', newLibCode);
      await setDoc(libraryRef, {
        ownerName: name,
        ownerUid: currentUid || null,
        linkedUids: currentUid ? [currentUid] : [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      });

      // 2. Save store state & persistence
      setLibraryCode(newLibCode);
      setUserName(name);
      if (currentUid) setLinkedUids([currentUid]);

      // 3. Add trip to newly created library
      await addTripToLibrary(newLibCode, code, meta);

      // 4. Register author so notes and files can be created
      await registerAuthor(name, code);

      // 5. Activate this trip
      setTripCode(code);

      // 6. Cleanup pending storage
      try {
        localStorage.removeItem('nomadic_pending_join');
      } catch {}

      showToast(`Вы успешно присоединились к поездке «${meta.title || code}»`);
      onDismiss();
    } catch (err) {
      console.error("Error joining trip from invite:", err);
      setError('Не удалось подключиться к поездке. Попробуйте еще раз.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSyncSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inputLibraryCode.trim().toUpperCase();
    if (!code) return;
    const nameCheck = validateTravelerName(inputUserName);
    if (!nameCheck.valid) {
      setError(nameCheck.error || 'Укажите корректное имя');
      return;
    }
    const name = nameCheck.cleaned;

    setIsLoading(true);
    setError(null);
    setSyncProgress(null);

    try {
      // 1. Strict verification: library document must explicitly exist
      const libraryRef = doc(db, 'libraries', code);
      const librarySnap = await getDoc(libraryRef);

      if (librarySnap.exists()) {
        // Связываем UID текущего устройства с существующей библиотекой, заметками и правами создателя
        await linkGuestLibraryAndUids(code, name, (msg) => setSyncProgress(msg));

        showToast(`Библиотека ${code} и ваши заметки синхронизированы`);
        onDismiss();
        return;
      }

      // 2. Strict verification: check if user entered an exact TRIP code
      const tripInfo = await fetchTripMeta(code);
      if (tripInfo) {
        // Ensure anonymous auth is resolved before creating library
        let currentUid = userUid || auth.currentUser?.uid;
        if (!currentUid) {
          try {
            const cred = await signInAnonymously(auth);
            currentUid = cred.user.uid;
            setUserUid(currentUid);
          } catch (e) {
            console.warn("Auth initialization error during sync:", e);
          }
        }

        // Automatically create a library and link this trip!
        const newLibCode = generateLibraryCode();
        await setDoc(doc(db, 'libraries', newLibCode), { 
          ownerName: name,
          ownerUid: currentUid || null,
          linkedUids: currentUid ? [currentUid] : [],
          createdAt: Date.now(),
          updatedAt: Date.now()
        });

        setLibraryCode(newLibCode);
        setUserName(name);
        if (currentUid) setLinkedUids([currentUid]);
        await addTripToLibrary(newLibCode, code, tripInfo);
        await registerAuthor(name, code);
        setTripCode(code);

        showToast(`Найдена поездка «${tripInfo.title || code}»! Она добавлена в вашу библиотеку.`);
        onDismiss();
        return;
      }

      setError('Библиотека или поездка с таким кодом не найдена');
    } catch (err) {
      console.error(err);
      setError('Произошла ошибка при синхронизации.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameCheck = validateTravelerName(inputUserName);
    if (!nameCheck.valid) {
      setError(nameCheck.error || 'Укажите корректное имя');
      return;
    }
    const name = nameCheck.cleaned;

    setIsLoading(true);
    setError(null);

    try {
      // Ensure anonymous auth is resolved before creating library
      let currentUid = userUid || auth.currentUser?.uid;
      if (!currentUid) {
        try {
          const cred = await signInAnonymously(auth);
          currentUid = cred.user.uid;
          setUserUid(currentUid);
        } catch (e) {
          console.warn("Auth initialization error during new user setup:", e);
        }
      }

      const newCode = generateLibraryCode();
      const libraryRef = doc(db, 'libraries', newCode);
      
      await setDoc(libraryRef, {
        ownerName: name,
        ownerUid: currentUid || null,
        linkedUids: currentUid ? [currentUid] : [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      });

      setLibraryCode(newCode);
      setUserName(name);
      if (currentUid) setLinkedUids([currentUid]);
      
      setStep('add_trip');
    } catch (err) {
      console.error(err);
      setError('Ошибка при создании профиля.');
    } finally {
      setIsLoading(false);
    }
  };

  if (step === 'add_trip') {
    return <AddTripModal onClose={onDismiss} />;
  }

  const onClose = onDismiss;
  const isOpen = true;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      preventBackdropClose={isLoading}
      maxWidth="md"
      showHandle
      showCloseButton={false}
    >
      <AnimateHeight>
        {/* --- STEP: JOIN TRIP VIA INVITE LINK --- */}
        {step === 'join_trip' && (
          <div className="flex flex-col">
            {isCheckingTrip ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <CompassLoader size="lg" className="mb-3" />
                <p className="text-sm text-[var(--text-color)] font-semibold">Проверяем ссылку на поездку…</p>
                <p className="text-xs text-[var(--text-muted)] mt-1 font-mono">{pendingJoinCode}</p>
              </div>
            ) : tripNotFound ? (
              <div className="flex flex-col items-center text-center py-2">
                <div className="w-12 h-12 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-2xl flex items-center justify-center mb-3.5">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <h2 className="text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] mb-1.5">
                  Поездка не найдена
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mb-5 leading-relaxed">
                  Поездка с кодом <strong className="font-mono text-[var(--text-color)]">{pendingJoinCode}</strong> не существует или ссылка устарела.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('nomadic_pending_join');
                    } catch {}
                    setStep('initial');
                  }}
                  className="w-full h-[42px] px-4 bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity cursor-pointer border-none flex items-center justify-center"
                >
                  Продолжить без неё
                </button>
              </div>
            ) : isTripLocked ? (
              <div className="flex flex-col items-center text-center py-2">
                <div className="w-12 h-12 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-2xl flex items-center justify-center mb-3.5">
                  <Lock className="w-6 h-6" />
                </div>
                <h2 className="text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] mb-1.5">
                  Поездка закрыта
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mb-5 leading-relaxed">
                  Создатель ограничил доступ к поездке <strong className="font-mono text-[var(--text-color)]">{pendingJoinCode}</strong> для новых участников.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('nomadic_pending_join');
                    } catch {}
                    setStep('initial');
                  }}
                  className="w-full h-[42px] px-4 bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity cursor-pointer border-none flex items-center justify-center"
                >
                  Продолжить без неё
                </button>
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="w-12 h-12 bg-[var(--highlight-bg)] border border-[var(--border-color)] rounded-2xl flex items-center justify-center mb-3.5 self-center">
                  <Users className="w-6 h-6 text-[var(--accent-color)]" />
                </div>

                <div className="text-center mb-4">
                  <span className="inline-block text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--highlight-bg)] text-[var(--accent-color)] uppercase tracking-wider mb-1.5">
                    Приглашение
                  </span>
                  <h2 className="text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] mb-1">
                    {pendingTripMeta?.title || 'Присоединение к поездке'}
                  </h2>
                  {pendingTripMeta?.subtitle && (
                    <p className="text-xs text-[var(--text-muted)] mb-1.5">
                      {pendingTripMeta.subtitle}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                    Введите ваше имя, чтобы присоединиться к попутчикам и вести совместные заметки.
                  </p>
                </div>

                {error && (
                  <div className="mb-3.5 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs text-center">
                    {error}
                  </div>
                )}

                <form onSubmit={handleJoinTripSubmit} className="flex flex-col gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                      Ваше имя
                    </label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none" />
                      <input 
                        type="text" 
                        value={inputUserName}
                        onChange={e => setInputUserName(e.target.value)}
                        required
                        autoFocus
                        placeholder="Например: Анна"
                        autoCapitalize="words"
                        autoComplete="name"
                        enterKeyHint="done"
                        className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl pl-10 pr-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                      />
                    </div>
                  </div>

                  {(pendingTripMeta?.hasPin || pendingTripMeta?.pinHash) && (
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                        <span>PIN-код поездки</span>
                      </label>
                      <input 
                        type="password" 
                        inputMode="numeric"
                        maxLength={8}
                        value={inputPin}
                        onChange={e => setInputPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                        required
                        placeholder="4–8 цифр"
                        className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-left font-mono text-base font-semibold tracking-[0.18em] text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-2 mt-1">
                    <button
                      type="submit"
                      disabled={Boolean(isLoading || !inputUserName.trim() || ((pendingTripMeta?.hasPin || pendingTripMeta?.pinHash) && inputPin.trim().length < 4))}
                      className="w-full h-[42px] bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl flex items-center justify-center hover:opacity-90 active:scale-[0.99] transition-[opacity,transform] disabled:opacity-50 cursor-pointer border-none shadow-sm"
                    >
                      {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Присоединиться к поездке'}
                    </button>
                    
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => {
                        try {
                          localStorage.removeItem('nomadic_pending_join');
                        } catch {}
                        setStep('initial');
                      }}
                      className="w-full py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors cursor-pointer bg-transparent border-none font-medium"
                    >
                      Начать с нуля без этой поездки
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* --- STEP: INITIAL ONBOARDING --- */}
        {step === 'initial' && (
          <div className="flex flex-col items-center text-center py-1">
            <div className="w-12 h-12 bg-[var(--highlight-bg)] border border-[var(--border-color)] rounded-2xl flex items-center justify-center mb-4">
              <Compass className="w-6 h-6 text-[var(--accent-color)]" />
            </div>
            <h2 className="text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] mb-1.5">
              Добро пожаловать
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed mb-5">
              Войдите в свой аккаунт, введите код поездки с другого устройства или начните с чистого листа.
            </p>

            <div className="flex flex-col gap-2.5 w-full">
              <button
                type="button"
                onClick={() => {
                  onDismiss();
                  useUiStore.getState().openAuthModal();
                }}
                className="w-full h-[42px] px-4 bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] text-[var(--text-color)] text-sm font-semibold rounded-xl transition-colors flex items-center justify-between group cursor-pointer border border-[var(--border-color)]"
              >
                <div className="flex items-center gap-2.5">
                  <User className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>Войти в аккаунт (Google, Почта)</span>
                </div>
                <ArrowRight className="w-4 h-4 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
              </button>

              <button
                type="button"
                onClick={() => setStep('sync')}
                className="w-full h-[42px] px-4 bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] text-[var(--text-color)] text-sm font-semibold rounded-xl transition-colors flex items-center justify-between group cursor-pointer border border-[var(--border-color)]"
              >
                <div className="flex items-center gap-2.5">
                  <Library className="w-4 h-4 text-[var(--accent-color)]" />
                  <span>Ввести 6-значный код</span>
                </div>
                <ArrowRight className="w-4 h-4 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
              </button>
              
              <button
                type="button"
                onClick={() => setStep('new')}
                className="w-full h-[42px] px-4 bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity flex items-center justify-center cursor-pointer border-none shadow-sm"
              >
                Начать с нуля
              </button>
            </div>
          </div>
        )}

        {/* --- STEP: SYNC BY CODE --- */}
        {step === 'sync' && (
          <div className="flex flex-col">
            <h2 className="text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] mb-1">
              Ввод кода
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed mb-4">
              Введите код поездки или библиотеки и ваше имя для заметок.
            </p>
            
            {error && (
              <div className="mb-3.5 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleSyncSubmit} className="flex flex-col gap-3.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Код поездки или библиотеки
                  </label>
                  <span className="text-[10px] text-[var(--text-muted)] opacity-70 font-normal normal-case">
                    6 символов
                  </span>
                </div>
                <input 
                  type="text" 
                  value={inputLibraryCode}
                  onChange={e => setInputLibraryCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  required
                  placeholder="Например: ABC123"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck="false"
                  enterKeyHint="next"
                  className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-left font-mono text-base font-semibold uppercase tracking-[0.18em] text-[var(--text-color)] placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                />
              </div>
              
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Ваше имя для заметок
                </label>
                <input 
                  type="text" 
                  value={inputUserName}
                  onChange={e => setInputUserName(e.target.value)}
                  required
                  placeholder="Например: Александр"
                  autoCapitalize="words"
                  autoComplete="name"
                  enterKeyHint="done"
                  className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                />
              </div>

              {syncProgress && (
                <div className="text-xs font-medium text-[var(--accent-color)] text-center my-1">
                  {syncProgress}
                </div>
              )}

              <div className="flex gap-2.5 mt-1">
                <button
                  type="button"
                  onClick={() => setStep('initial')}
                  disabled={isLoading}
                  className="flex-1 h-[42px] px-4 bg-[var(--highlight-bg)] text-[var(--text-color)] text-sm font-semibold rounded-xl hover:bg-[var(--border-color)] transition-colors cursor-pointer border border-[var(--border-color)] flex items-center justify-center"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !inputLibraryCode.trim() || !inputUserName.trim()}
                  className="flex-1 h-[42px] px-4 bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer border-none shadow-sm"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Войти'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* --- STEP: NEW USER SETUP --- */}
        {step === 'new' && (
          <div className="flex flex-col">
            <h2 className="text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] mb-1">
              Знакомство
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed mb-4">
              Как вас зовут? Это имя будет отображаться рядом с вашими заметками.
            </p>

            {error && (
              <div className="mb-3.5 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleNewUserSubmit} className="flex flex-col gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Ваше имя
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none" />
                  <input 
                    type="text" 
                    value={inputUserName}
                    onChange={e => setInputUserName(e.target.value)}
                    required
                    autoFocus
                    placeholder="Например: Александр"
                    autoCapitalize="words"
                    autoComplete="name"
                    enterKeyHint="done"
                    className="w-full h-[42px] bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl pl-10 pr-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-color)] transition-colors box-border"
                  />
                </div>
              </div>

              <div className="flex gap-2.5 mt-1">
                <button
                  type="button"
                  onClick={() => setStep('initial')}
                  disabled={isLoading}
                  className="flex-1 h-[42px] px-4 bg-[var(--highlight-bg)] text-[var(--text-color)] text-sm font-semibold rounded-xl hover:bg-[var(--border-color)] transition-colors cursor-pointer border border-[var(--border-color)] flex items-center justify-center"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !inputUserName.trim()}
                  className="flex-1 h-[42px] px-4 bg-[var(--accent-color)] text-white text-sm font-semibold rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer border-none shadow-sm"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Продолжить'}
                </button>
              </div>
            </form>
          </div>
        )}
      </AnimateHeight>
    </Modal>
  );
};

import React, { useState, useEffect } from 'react';
import { Library, Loader2, Compass, ArrowRight, User, Users, AlertCircle, Lock, KeyRound } from 'lucide-react';
import { CompassLoader } from '../common/CompassLoader';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { auth, db, signInAnonymously } from '../../lib/firebase';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { useLibraryStore, TripMeta } from '../../store/useLibraryStore';
import { AddTripModal } from '../library/AddTripModal';
import { showToast } from '../../lib/toast';
import { Modal } from '../ui/Modal';
import { generateSecureCode, verifyTripPin, markTripUnlocked } from '../../lib/security';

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
  const { setLibraryCode, setUserName, setTripCode, userUid, setUserUid } = useAppStore();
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
    const name = inputUserName.trim();
    if (!name || !pendingJoinCode) return;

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

      // 1. Create personal library with owner metadata
      const newLibCode = generateLibraryCode();
      const libraryRef = doc(db, 'libraries', newLibCode);
      await setDoc(libraryRef, {
        ownerName: name,
        ownerUid: currentUid || null,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });

      // 2. Save store state & persistence
      setLibraryCode(newLibCode);
      setUserName(name);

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
    const name = inputUserName.trim();
    if (!code || !name) return;

    setIsLoading(true);
    setError(null);
    setSyncProgress(null);

    try {
      // 1. Strict verification: library document must explicitly exist
      const libraryRef = doc(db, 'libraries', code);
      const librarySnap = await getDoc(libraryRef);

      if (librarySnap.exists()) {
        // Standard library sync
        setLibraryCode(code);
        setUserName(name);

        const tripsSnapshot = await getDocs(collection(db, 'libraries', code, 'trips'));
        const tripCodes = tripsSnapshot.docs.map(d => d.id);

        if (userUid && tripCodes.length > 0) {
          let count = 0;
          for (const tripCode of tripCodes) {
            count++;
            setSyncProgress(`Синхронизируем поездки... ${count} из ${tripCodes.length}`);
            try {
              await registerAuthor(name, tripCode);
            } catch (err) {
              console.warn(`Failed to register author for trip ${tripCode}`, err);
            }
          }
        }

        showToast(`Библиотека ${code} успешно синхронизирована`);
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
          createdAt: Date.now(),
          updatedAt: Date.now()
        });

        setLibraryCode(newLibCode);
        setUserName(name);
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
    const name = inputUserName.trim();
    if (!name) return;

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
        createdAt: Date.now(),
        updatedAt: Date.now()
      });

      setLibraryCode(newCode);
      setUserName(name);
      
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
      maxWidth="md"
      animateHeight
      showHandle
      showCloseButton={false}
      bodyClassName="sm:p-8"
    >
        {/* --- STEP: JOIN TRIP VIA INVITE LINK --- */}
        {step === 'join_trip' && (
          <div className="flex flex-col">
            {isCheckingTrip ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CompassLoader size="lg" className="mb-4" />
                <p className="text-[var(--text-color)] font-medium">Проверяем ссылку на поездку…</p>
                <p className="text-xs text-[var(--text-muted)] mt-1 font-mono">{pendingJoinCode}</p>
              </div>
            ) : tripNotFound ? (
              <div className="flex flex-col items-center text-center py-4">
                <div className="w-16 h-16 bg-amber-500/10 text-amber-500 rounded-2xl flex items-center justify-center mb-4">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-bold text-[var(--text-color)] mb-2">Поездка не найдена</h2>
                <p className="text-sm text-[var(--text-muted)] mb-6 leading-relaxed">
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
                  className="w-full py-3.5 px-4 bg-[var(--accent-color)] text-white font-medium rounded-xl hover:opacity-90 transition-opacity cursor-pointer border-none"
                >
                  Продолжить без неё
                </button>
              </div>
            ) : isTripLocked ? (
              <div className="flex flex-col items-center text-center py-4">
                <div className="w-16 h-16 bg-amber-500/10 text-amber-500 rounded-2xl flex items-center justify-center mb-4">
                  <Lock className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-bold text-[var(--text-color)] mb-2">Поездка закрыта</h2>
                <p className="text-sm text-[var(--text-muted)] mb-6 leading-relaxed">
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
                  className="w-full py-3.5 px-4 bg-[var(--accent-color)] text-white font-medium rounded-xl hover:opacity-90 transition-opacity cursor-pointer border-none"
                >
                  Продолжить без неё
                </button>
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="w-16 h-16 bg-[var(--highlight-bg)] rounded-2xl flex items-center justify-center mb-5 self-center">
                  <Users className="w-8 h-8 text-[var(--accent-color)]" />
                </div>

                <div className="text-center mb-6">
                  <span className="inline-block text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--highlight-bg)] text-[var(--accent-color)] uppercase tracking-wider mb-2">
                    Приглашение
                  </span>
                  <h2 className="text-2xl font-bold text-[var(--text-color)] mb-1.5">
                    {pendingTripMeta?.title || 'Присоединение к поездке'}
                  </h2>
                  {pendingTripMeta?.subtitle && (
                    <p className="text-xs text-[var(--text-muted)] mb-2">
                      {pendingTripMeta.subtitle}
                    </p>
                  )}
                  <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                    Введите ваше имя, чтобы присоединиться к попутчикам и вести совместные заметки.
                  </p>
                </div>

                {error && (
                  <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-sm text-center">
                    {error}
                  </div>
                )}

                <form onSubmit={handleJoinTripSubmit} className="flex flex-col gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--text-muted)] mb-1.5">Ваше имя</label>
                    <div className="relative">
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--text-muted)]" />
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
                        className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl pl-11 pr-4 py-3 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                      />
                    </div>
                  </div>

                  {(pendingTripMeta?.hasPin || pendingTripMeta?.pinHash) && (
                    <div>
                      <label className="block text-sm font-medium text-[var(--text-muted)] mb-1.5 flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-[var(--accent-color)]" />
                        <span>PIN-код поездки</span>
                      </label>
                      <input 
                        type="password" 
                        inputMode="numeric"
                        maxLength={8}
                        value={inputPin}
                        onChange={e => setInputPin(e.target.value)}
                        required
                        placeholder="••••"
                        className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] font-mono tracking-widest text-center text-lg"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5 mt-2">
                    <button
                      type="submit"
                      disabled={Boolean(isLoading || !inputUserName.trim() || ((pendingTripMeta?.hasPin || pendingTripMeta?.pinHash) && inputPin.trim().length < 4))}
                      className="w-full py-3.5 bg-[var(--accent-color)] text-white font-semibold rounded-xl flex items-center justify-center hover:opacity-90 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer border-none shadow-md"
                    >
                      {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Присоединиться к поездке'}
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
                      className="w-full py-2.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors cursor-pointer bg-transparent border-none"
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
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 bg-[var(--highlight-bg)] rounded-2xl flex items-center justify-center mb-6">
              <Compass className="w-8 h-8 text-[var(--accent-color)]" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--text-color)] mb-2">Добро пожаловать</h2>
            <p className="text-[var(--text-muted)] mb-8">У вас есть код поездки или код библиотеки с другого устройства?</p>

            <div className="flex flex-col gap-3 w-full">
              <button
                type="button"
                onClick={() => setStep('sync')}
                className="w-full py-3.5 px-4 bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] text-[var(--text-color)] font-medium rounded-xl transition-colors flex items-center justify-between group cursor-pointer border-none"
              >
                <div className="flex items-center gap-3">
                  <Library className="w-5 h-5 opacity-70" />
                  <span>Да, ввести код</span>
                </div>
                <ArrowRight className="w-4 h-4 opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
              </button>
              
              <button
                type="button"
                onClick={() => setStep('new')}
                className="w-full py-3.5 px-4 bg-[var(--accent-color)] text-white font-medium rounded-xl hover:opacity-90 transition-opacity flex items-center justify-center cursor-pointer border-none shadow-md"
              >
                Нет, начать с нуля
              </button>
            </div>
          </div>
        )}

        {/* --- STEP: SYNC BY CODE --- */}
        {step === 'sync' && (
          <div className="flex flex-col">
            <h2 className="text-xl font-bold text-[var(--text-color)] mb-1">Ввод кода</h2>
            <p className="text-sm text-[var(--text-muted)] mb-6">Введите код поездки или библиотеки и ваше имя для заметок.</p>
            
            {error && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-sm text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleSyncSubmit} className="flex flex-col gap-4">
              <div>
                <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Код поездки или библиотеки</label>
                <input 
                  type="text" 
                  value={inputLibraryCode}
                  onChange={e => setInputLibraryCode(e.target.value)}
                  required
                  placeholder="Например: A1B2C3"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck="false"
                  enterKeyHint="next"
                  className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)] uppercase font-mono tracking-wider"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Ваше имя для заметок</label>
                <input 
                  type="text" 
                  value={inputUserName}
                  onChange={e => setInputUserName(e.target.value)}
                  required
                  placeholder="Например: Александр"
                  autoCapitalize="words"
                  autoComplete="name"
                  enterKeyHint="done"
                  className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                />
              </div>

              {syncProgress && (
                <div className="text-sm font-medium text-[var(--accent-color)] text-center my-2">
                  {syncProgress}
                </div>
              )}

              <div className="flex gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setStep('initial')}
                  disabled={isLoading}
                  className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity cursor-pointer border-none"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !inputLibraryCode.trim() || !inputUserName.trim()}
                  className="flex-1 py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer border-none shadow-md"
                >
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Войти'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* --- STEP: NEW USER SETUP --- */}
        {step === 'new' && (
          <div className="flex flex-col">
            <h2 className="text-xl font-bold text-[var(--text-color)] mb-1">Знакомство</h2>
            <p className="text-sm text-[var(--text-muted)] mb-6">Как вас зовут? Это имя будет отображаться рядом с вашими заметками.</p>

            {error && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-sm text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleNewUserSubmit} className="flex flex-col gap-4">
              <div>
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--text-muted)]" />
                  <input 
                    type="text" 
                    value={inputUserName}
                    onChange={e => setInputUserName(e.target.value)}
                    required
                    autoFocus
                    placeholder="Ваше имя"
                    autoCapitalize="words"
                    autoComplete="name"
                    enterKeyHint="done"
                    className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl pl-11 pr-4 py-3 text-[var(--text-color)] focus:outline-none focus:border-[var(--accent-color)]"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setStep('initial')}
                  disabled={isLoading}
                  className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity cursor-pointer border-none"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !inputUserName.trim()}
                  className="flex-1 py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer border-none shadow-md"
                >
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Продолжить'}
                </button>
              </div>
            </form>
          </div>
        )}
    </Modal>
  );
};

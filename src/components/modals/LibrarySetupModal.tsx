import { useScrollLock } from "../../hooks/useScrollLock";
import { useState } from 'react';
import { Library, Loader2, Compass, ArrowRight, User } from 'lucide-react';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAppStore, registerAuthor } from '../../store/useAppStore';
import { AddTripModal } from '../library/AddTripModal';

const generateLibraryCode = () => {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from({ length: 6 }, () => characters[Math.floor(Math.random() * characters.length)]).join('');
};

export const LibrarySetupModal = ({ onDismiss, hasPendingJoin }: { onDismiss: () => void, hasPendingJoin?: boolean }) => {  useScrollLock(true);
  // 'initial' | 'sync' | 'new' | 'add_trip'
  const [step, setStep] = useState<'initial' | 'sync' | 'new' | 'add_trip'>('initial');
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);

  // Sync Form State
  const [inputLibraryCode, setInputLibraryCode] = useState('');
  const [inputUserName, setInputUserName] = useState('');

  // Store actions
  const { setLibraryCode, setUserName, userUid } = useAppStore();

  const handleSyncSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inputLibraryCode.trim().toUpperCase();
    const name = inputUserName.trim();
    if (!code || !name) return;

    setIsLoading(true);
    setError(null);
    setSyncProgress(null);

    try {
      // 1. Verify library exists
      const libraryRef = doc(db, 'libraries', code);
      const librarySnap = await getDoc(libraryRef);
      if (!librarySnap.exists()) {
        setError('Библиотека с таким кодом не найдена');
        setIsLoading(false);
        return;
      }

      // 2. Save libraryCode and userName locally
      setLibraryCode(code);
      setUserName(name);

      // 3. Get all tripCodes in library
      const tripsSnapshot = await getDocs(collection(db, 'libraries', code, 'trips'));
      const tripCodes = tripsSnapshot.docs.map(d => d.id);

      // 4. Register author for EACH trip (for sync to allow editing)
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

      // Finish
      onDismiss();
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
      const newCode = generateLibraryCode();
      const libraryRef = doc(db, 'libraries', newCode);
      
      // We don't overwrite if extremely rarely conflicts, assume UUID-like safety for 6 chars is acceptable for now
      // Let's just create it
      await setDoc(libraryRef, {
        createdAt: Date.now()
      });

      setLibraryCode(newCode);
      setUserName(name);
      
      if (hasPendingJoin) {
        onDismiss();
      } else {
        setStep('add_trip');
      }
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

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--surface-color)] p-6 md:p-8 rounded-3xl w-full max-w-md shadow-2xl relative border border-[var(--border-color)] max-h-[85vh] overflow-y-auto min-h-0 flex flex-col">
        
        {step === 'initial' && (
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 bg-[var(--highlight-bg)] rounded-2xl flex items-center justify-center mb-6">
              <Compass className="w-8 h-8 text-[var(--accent-color)]" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--text-color)] mb-2">Добро пожаловать</h2>
            <p className="text-[var(--text-muted)] mb-8">У вас есть код библиотеки — от попутчика или с другого устройства?</p>

            <div className="flex flex-col gap-3 w-full">
              <button
                onClick={() => setStep('sync')}
                className="w-full py-3.5 px-4 bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] text-[var(--text-color)] font-medium rounded-xl transition-colors flex items-center justify-between group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Library className="w-5 h-5 opacity-70" />
                  <span>Да, ввести код</span>
                </div>
                <ArrowRight className="w-4 h-4 opacity-50 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
              </button>
              
              <button
                onClick={() => setStep('new')}
                className="w-full py-3.5 px-4 bg-[var(--accent-color)] text-white font-medium rounded-xl hover:opacity-90 transition-opacity flex items-center justify-center cursor-pointer"
              >
                Нет, начать с нуля
              </button>
            </div>
          </div>
        )}

        {step === 'sync' && (
          <div className="flex flex-col">
            <h2 className="text-xl font-bold text-[var(--text-color)] mb-1">Синхронизация</h2>
            <p className="text-sm text-[var(--text-muted)] mb-6">Введите код библиотеки с вашего другого устройства и ваше имя для заметок.</p>
            
            {error && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-sm text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleSyncSubmit} className="flex flex-col gap-4">
              <div>
                <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Код библиотеки</label>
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
                <label className="block text-sm font-medium text-[var(--text-muted)] mb-1">Имя (как на другом устройстве)</label>
                <input 
                  type="text" 
                  value={inputUserName}
                  onChange={e => setInputUserName(e.target.value)}
                  required
                  placeholder="Ваше имя"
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
                  className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity cursor-pointer"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !inputLibraryCode || !inputUserName}
                  className="flex-1 py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Войти'}
                </button>
              </div>
            </form>
          </div>
        )}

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
                  className="flex-1 py-3 bg-[var(--highlight-bg)] text-[var(--text-color)] font-medium rounded-xl hover:opacity-80 transition-opacity cursor-pointer"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={isLoading || !inputUserName}
                  className="flex-1 py-3 bg-[var(--accent-color)] text-white font-medium rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Продолжить'}
                </button>
              </div>
            </form>
          </div>
        )}

      </div>
    </div>
  );
};

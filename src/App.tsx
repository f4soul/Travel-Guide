import { useEffect, useState } from 'react';
import { Compass, Loader2 } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, signInAnonymously } from './lib/firebase';
import { defaultTripConfig, loadTripConfig, TripConfig } from './lib/tripConfig';
import { useAppStore, registerAuthor } from './store/useAppStore';
import { useUiStore, PanelType } from './store/useUiStore';
import { useDataStore } from './store/useDataStore';
import { TopNav } from './components/layout/TopNav';
import { BottomNav } from './components/layout/BottomNav';
import { MiniMap } from './components/layout/MiniMap';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { MarkdownReader } from './components/guide/MarkdownReader';
import { SidePanel } from './components/modals/SidePanel';
import { TocPanel } from './components/modals/TocPanel';
import { BookmarksPanel } from './components/modals/BookmarksPanel';
import { NotesPanel } from './components/modals/NotesPanel';
import { SearchPanel } from './components/modals/SearchPanel';
import { useMobileGestures } from './hooks/useMobileGestures';

const PANEL_TITLES: Record<NonNullable<PanelType>, string> = {
  toc: 'Оглавление',
  search: 'Поиск',
  bookmarks: 'Закладки',
  notes: 'Заметки',
};

const generateTripCode = () => {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from({ length: 6 }, () => characters[Math.floor(Math.random() * characters.length)]).join('');
};

function App() {
  useMobileGestures();
  const { isAuthReady, setAuthReady, setUserUid, tripCode, setTripCode, userName, setUserName, userUid } = useAppStore();
  const { activePanel, activeNoteSection } = useUiStore();
  const { subscribeToTripData } = useDataStore();
  const [guideContent, setGuideContent] = useState('');
  const [isLoadingGuide, setIsLoadingGuide] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [tripConfig, setTripConfig] = useState<TripConfig>(defaultTripConfig);
  const [tripError, setTripError] = useState<string | null>(null);
  const [isSubmittingTrip, setIsSubmittingTrip] = useState(false);
  const [isWelcomeDismissed, setIsWelcomeDismissed] = useState(false);

  useEffect(() => {
    if (isAuthReady && tripCode && userName && (userUid || auth.currentUser?.uid)) {
      registerAuthor(userName, tripCode);
    }
  }, [isAuthReady, tripCode, userName, userUid]);

  useEffect(() => {
    if (activeNoteSection) {
      window.history.pushState({ panel: 'note-thread' }, '');
    }

    const handlePopState = (e: PopStateEvent) => {
      if (!e.state || e.state.panel !== 'note-thread') {
        const currentNoteSection = useUiStore.getState().activeNoteSection;
        if (currentNoteSection) {
          useUiStore.getState().setActiveNoteSection(null);
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [activeNoteSection]);


  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    // Отключаем и удаляем Service Worker в режиме разработки
    if (import.meta.env.DEV) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const registration of registrations) {
          registration.unregister();
        }
      });
      return;
    }

    navigator.serviceWorker.register('/sw.js').then((registration) => {
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            setWaitingWorker(newWorker);
            setUpdateAvailable(true);
          }
        });
      });
    }).catch((error) => console.error('Service Worker registration failed:', error));

    let refreshing = false;
    const reload = () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', reload);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', reload);
  }, []);

  useEffect(() => {
    let active = true;
    loadTripConfig().then((config) => {
      if (!active) return;
      setTripConfig(config);
      document.title = config.title;
      document.documentElement.style.setProperty('--accent-color-light', config.accentColor);
      document.documentElement.style.setProperty('--accent-color-dark', config.accentColorDark);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserUid(user.uid);
      } else {
        setUserUid(null);
        signInAnonymously(auth).catch((error) => {
          console.error('Auth error:', error);
          if (error.code === 'auth/admin-restricted-operation' || error.code === 'auth/operation-not-allowed') {
            import('./lib/toast').then(({ showToast }) => {
              showToast('Ошибка: включите Anonymous Auth в Firebase Console');
            });
          }
        });
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [setAuthReady, setUserUid]);

  useEffect(() => {
    if (isAuthReady && tripCode) return subscribeToTripData(tripCode);
  }, [isAuthReady, tripCode, subscribeToTripData]);

  // Keep the guide available without a network connection or a selected shared trip.
  useEffect(() => {
    if (!isAuthReady) return;
    setIsLoadingGuide(true);
    fetch(tripConfig.guideFile)
      .then((response) => {
        if (!response.ok) throw new Error('Failed to load the guide');
        return response.text();
      })
      .then(setGuideContent)
      .catch((error) => {
        console.error(error);
        setGuideContent('# Ошибка\n\nНе удалось загрузить путеводитель.');
      })
      .finally(() => setIsLoadingGuide(false));
  }, [isAuthReady, tripConfig.guideFile]);

  const handleSetTripCode = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get('userName') || '').trim();
    const isNewTrip = formData.get('action') === 'create';
    const code = isNewTrip ? generateTripCode() : String(formData.get('tripCode') || '').trim().toUpperCase();

    if (!name) return setTripError('Укажите ваше имя.');
    if (!isNewTrip && !/^[A-Z0-9]{6}$/.test(code)) {
      return setTripError('Код поездки должен состоять из 6 латинских букв или цифр.');
    }

    setTripError(null);
    setIsSubmittingTrip(true);
    try {
      const infoRef = doc(db, 'trips', code, 'meta', 'info');
      if (isNewTrip) {
        await setDoc(infoRef, { createdAt: Date.now(), author: name, authorId: auth.currentUser?.uid || null });
      } else if (navigator.onLine) {
        const tripInfo = await getDoc(infoRef);
        if (!tripInfo.exists()) {
          setTripError('Поездка с таким кодом не найдена. Проверьте код или создайте новую поездку.');
          return;
        }
      }
      setUserName(name);
      setTripCode(code);
      if (auth.currentUser?.uid || userUid) {
        registerAuthor(name, code);
      }
    } catch (error) {
      console.error('Unable to start trip', error);
      setTripError(navigator.onLine ? 'Не удалось подключиться к поездке. Повторите попытку.' : 'Нет связи: гид доступен, но новую поездку сейчас создать нельзя.');
    } finally {
      setIsSubmittingTrip(false);
    }
  };

  if (!isAuthReady) {
    return <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[var(--bg-color)] text-[var(--text-color)] p-6"><Loader2 className="w-10 h-10 animate-spin text-[var(--accent-color)] mb-4" /><p className="text-[var(--text-muted)] font-medium">Синхронизация с Firebase…</p></div>;
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-color)] text-[var(--text-color)]">
      <MiniMap /><ScrollToTop />{tripCode && <><TopNav /><BottomNav /><SidePanel title={activePanel ? PANEL_TITLES[activePanel] : ''}>{activePanel === 'toc' && <TocPanel />}{activePanel === 'search' && <SearchPanel />}{activePanel === 'bookmarks' && <BookmarksPanel />}{activePanel === 'notes' && <NotesPanel />}</SidePanel></>}
      <main className={tripCode ? 'pt-[var(--header-height)] md:pl-[100px] w-full max-w-full relative' : 'w-full max-w-full relative'}>
        {updateAvailable && <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[200] bg-[var(--surface-color)] border border-[var(--accent-color)] text-[var(--text-color)] px-4 py-3 rounded-xl shadow-lg flex items-center gap-4"><span className="text-sm font-medium">Доступна новая версия</span><button onClick={() => waitingWorker?.postMessage({ type: 'SKIP_WAITING' })} className="bg-[var(--accent-color)] text-white px-3 py-1.5 rounded-lg text-sm font-bold hover:opacity-90">Обновить</button></div>}
        {isLoadingGuide ? <div className="flex flex-col items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-[var(--accent-color)] mb-4" /><p className="text-[var(--text-muted)]">Загрузка путеводителя…</p></div> : <MarkdownReader content={guideContent} />}
      </main>
      {!tripCode && !isWelcomeDismissed && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md overflow-y-auto font-sans">
          <div className="w-full max-w-[360px] sm:max-w-md bg-[var(--surface-color)] p-6 sm:p-8 rounded-3xl shadow-2xl border border-[var(--border-color)] text-center my-auto transition-all">
            <div className="w-14 h-14 sm:w-16 sm:h-16 bg-[var(--accent-color)]/10 text-[var(--accent-color)] rounded-2xl flex items-center justify-center mx-auto mb-4 sm:mb-5 shrink-0">
              <Compass className="w-7 h-7 sm:w-8 sm:h-8" />
            </div>
            
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-color)] mb-2 font-sans">
              {tripConfig.title}
            </h1>
            
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed mb-6 max-w-[280px] sm:max-w-xs mx-auto">
              Задайте имя и присоединитесь к совместной поездке. Сам гид уже доступен для чтения.
            </p>

            <form onSubmit={handleSetTripCode} className="flex flex-col gap-3 sm:gap-3.5">
              <div>
                <input 
                  name="userName" 
                  type="text" 
                  placeholder="Ваше имя (например: Алексей)" 
                  required 
                  defaultValue={useAppStore.getState().userName || ''} 
                  className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-center text-sm sm:text-base font-medium text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:border-[var(--accent-color)] focus:ring-2 focus:ring-[var(--accent-color)]/20 transition-all" 
                />
              </div>
              
              <div>
                <input 
                  name="tripCode" 
                  type="text" 
                  placeholder="Код из 6 символов" 
                  minLength={6} 
                  maxLength={6} 
                  className="w-full bg-[var(--bg-color)] border border-[var(--border-color)] rounded-xl px-4 py-3 text-center text-sm sm:text-base font-medium tracking-wider text-[var(--text-color)] placeholder:text-[var(--text-muted)]/60 focus:outline-none focus:border-[var(--accent-color)] focus:ring-2 focus:ring-[var(--accent-color)]/20 uppercase transition-all" 
                />
              </div>

              {tripError && (
                <p className="text-xs sm:text-sm text-red-600 dark:text-red-400 font-medium m-0" role="alert">
                  {tripError}
                </p>
              )}

              <button 
                name="action" 
                value="join" 
                type="submit" 
                disabled={isSubmittingTrip} 
                className="w-full bg-[var(--accent-color)] text-white font-semibold text-sm sm:text-base py-3 px-4 rounded-xl shadow-sm hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer mt-1"
              >
                {isSubmittingTrip ? 'Подключение…' : 'Присоединиться к поездке'}
              </button>

              <button 
                name="action" 
                value="create" 
                type="submit" 
                disabled={isSubmittingTrip || !navigator.onLine} 
                className="w-full bg-[var(--highlight-bg)] text-[var(--accent-color)] font-semibold text-sm py-2.5 px-4 rounded-xl hover:bg-[var(--accent-color)]/20 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
              >
                Создать новую поездку
              </button>

              <button 
                type="button" 
                onClick={() => setIsWelcomeDismissed(true)} 
                className="w-full text-[var(--text-muted)] text-xs sm:text-sm font-medium py-1.5 hover:text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent"
              >
                Читать гид без входа
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

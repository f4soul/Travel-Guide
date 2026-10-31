import { useEffect, useState, useCallback, Suspense, lazy } from 'react';
import { Loader2, AlertCircle, X } from 'lucide-react';
import { CompassLoader } from './components/common/CompassLoader';
import { vibrate } from './lib/haptics';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, setDoc, getDoc, collection, getDocs } from 'firebase/firestore';
import { auth, db, signInAnonymously } from './lib/firebase';
import { defaultTripConfig, loadTripConfig, TripConfig } from './lib/tripConfig';
import { useAppStore, registerAuthor } from './store/useAppStore';
import { useUiStore, PanelType } from './store/useUiStore';
import { useDataStore } from './store/useDataStore';
import { useLibraryStore } from './store/useLibraryStore';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { getCachedGuide, setCachedGuide } from './lib/guideCache';
import { showToast } from './lib/toast';
import { TopNav } from './components/layout/TopNav';
import { InstallBanner } from './components/layout/InstallBanner';
import { ToastContainer } from './components/layout/ToastContainer';
import { BottomNav } from './components/layout/BottomNav';
import { MiniMap } from './components/layout/MiniMap';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { MarkdownReader } from './components/guide/MarkdownReader';
import { SidePanel } from './components/modals/SidePanel';
import { TocPanel } from './components/modals/TocPanel';
import { BookmarksPanel } from './components/modals/BookmarksPanel';

const PANEL_CHUNK_WARMERS: Record<Exclude<PanelType, null>, Promise<unknown>> = {
  toc: Promise.resolve(),
  bookmarks: Promise.resolve(),
  notes: import('./components/modals/NotesPanel'),
  search: import('./components/modals/SearchPanel'),
  map: import('./components/modals/MapPanel'),
  weather: import('./components/modals/WeatherPanel'),
};

const MapPanel = lazy(() => import('./components/modals/MapPanel').then(m => ({ default: m.MapPanel })));
const WeatherPanel = lazy(() => import('./components/modals/WeatherPanel').then(m => ({ default: m.WeatherPanel })));
const NotesPanel = lazy(() => import('./components/modals/NotesPanel').then(m => ({ default: m.NotesPanel })));
const libraryScreenPromise = import('./components/library/LibraryScreen');
const LibraryScreen = lazy(() => libraryScreenPromise.then(m => ({ default: m.LibraryScreen })));
const SearchPanel = lazy(() => import('./components/modals/SearchPanel').then(m => ({ default: m.SearchPanel })));

import { LibrarySetupModal } from './components/modals/LibrarySetupModal';
import { WelcomeScreen } from './components/modals/WelcomeScreen';
import { UserNamePromptModal } from './components/modals/UserNamePromptModal';
import { useMobileGestures } from './hooks/useMobileGestures';
import { useIsDesktop } from './hooks/useIsDesktop';
import { useLayoutScrollAnchor } from './hooks/useLayoutScrollAnchor';

import { motion, AnimatePresence } from 'framer-motion';
import { backdropFade, bannerTop, screenOverlay, panelSectionFade } from './lib/motionPresets';
import { extractTripInfo, getCachedTripInfo, cacheTripInfo, setCachedOfflineReady } from './lib/tripInfo';

const PANEL_TITLES: Record<NonNullable<PanelType>, string> = {
  toc: 'Оглавление',
  search: 'Поиск',
  bookmarks: 'Закладки',
  notes: "Заметки",
  map: "Карта",
  weather: "Погода",
};

import { generateSecureCode, isTripUnlocked } from './lib/security';
import { TripPinModal } from './components/modals/TripPinModal';

const generateTripCode = () => generateSecureCode(6);

function App() {
  useMobileGestures();
  const isDesktop = useIsDesktop();
  useLayoutScrollAnchor();
  
  // Sync visual viewport height to a CSS variable to fix iOS Safari dvh bugs with keyboard
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const updateVvHeight = () => {
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      document.documentElement.style.setProperty('--vv-height', `${vh}px`);
    };
    
    updateVvHeight();
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateVvHeight);
      window.visualViewport.addEventListener('scroll', updateVvHeight);
    } else {
      window.addEventListener('resize', updateVvHeight);
    }
    
    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', updateVvHeight);
        window.visualViewport.removeEventListener('scroll', updateVvHeight);
      } else {
        window.removeEventListener('resize', updateVvHeight);
      }
    };
  }, []);

  const { isAuthReady, setAuthReady, setUserUid, libraryCode, setLibraryCode, tripCode, userName, userUid, guideRefreshTrigger } = useAppStore();
  const activePanel = useUiStore((s) => s.activePanel);
  const activeNoteSection = useUiStore((s) => s.activeNoteSection);
  const isMapExpanded = useUiStore((s) => s.isMapExpanded);
  const showLibrary = useUiStore((s) => s.showLibrary);
  const setShowLibrary = useUiStore((s) => s.setShowLibrary);
  const [hasMapBeenOpened, setHasMapBeenOpened] = useState(false);

  // Контент панели живёт на 380мс дольше, чем activePanel, —
  // чтобы тело панели не пустело во время анимации закрытия,
  // а при переключении панелей старая панель сохраняется до готовности чанка новой.
  const [displayPanel, setDisplayPanel] = useState<PanelType | null>(null);

  useEffect(() => {
    if (!tripCode) return;
    const warm = () => {
      Object.values(PANEL_CHUNK_WARMERS).forEach((p) => {
        p.catch(() => {});
      });
    };
    let id: number | ReturnType<typeof setTimeout>;
    if ('requestIdleCallback' in window) {
      id = (window as any).requestIdleCallback(warm, { timeout: 4000 });
    } else {
      id = setTimeout(warm, 1500);
    }
    return () => {
      if ('cancelIdleCallback' in window && typeof id === 'number') {
        (window as any).cancelIdleCallback(id);
      } else {
        clearTimeout(id);
      }
    };
  }, [tripCode]);

  useEffect(() => {
    if (activePanel !== null) {
      if (activePanel === displayPanel) return;
      let cancelled = false;
      const flip = () => {
        if (!cancelled) setDisplayPanel(activePanel);
      };
      const chunk = PANEL_CHUNK_WARMERS[activePanel];
      const safety = setTimeout(flip, 400); // страховка: никогда не ждём дольше 400 мс
      if (chunk) {
        chunk.then(flip, flip);
      } else {
        flip();
      }
      return () => {
        cancelled = true;
        clearTimeout(safety);
      };
    }
    const timer = setTimeout(() => setDisplayPanel(null), 380); // закрытие: как было
    return () => clearTimeout(timer);
  }, [activePanel]);

  useEffect(() => {
    if (activePanel === 'map') {
      setHasMapBeenOpened(true);
    }
  }, [activePanel]);

  // Global Hotkeys for Desktop
  useEffect(() => {
    if (!isDesktop) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // 1. Ctrl+K / Cmd+K -> Search
      const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac/.test(navigator.userAgent);
      const isModifier = isMac ? e.metaKey : e.ctrlKey;

      if (isModifier && e.key.toLowerCase() === 'k') {
        const activeEl = document.activeElement;
        const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA' || (activeEl as HTMLElement)?.isContentEditable;
        
        if (!isInput) {
          e.preventDefault();
          useUiStore.getState().setActivePanel('search');
        }
      }

      // 2. Escape -> Close Panels
      if (e.key === 'Escape') {
        // Модалка-слой перехватывает Escape сама — не закрываем за ней тред/панель
        if (document.querySelector('[data-modal-layer]')) return;
        const uiStore = useUiStore.getState();
        if (uiStore.showLibrary) {
          uiStore.setShowLibrary(false);
        } else if (uiStore.activeNoteSection) {
          uiStore.openNotesList();
        } else if (uiStore.activePanel) {
          uiStore.closePanel();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
  
  return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDesktop]);

  const { subscribeToTripData } = useDataStore();
  const { fetchTripMeta, addTripToLibrary, libraryTrips } = useLibraryStore();
  const [guideContent, setGuideContent] = useState('');
  const [isLoadingGuide, setIsLoadingGuide] = useState(false);
  const [guideLoadError, setGuideLoadError] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const handleUpdateApp = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    vibrate(15);

    try {
      // 1. Send SKIP_WAITING to waiting worker stored in state
      if (waitingWorker) {
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      }

      // 2. Query all Service Worker registrations and send SKIP_WAITING to any waiting or installing workers
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } else if (reg.installing) {
            reg.installing.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      }
    } catch (err) {
      console.warn('Failed to message service worker:', err);
    }

    // 3. Fallback reload: iOS Safari / iPadOS WebKit frequently fails to fire controllerchange.
    // Ensure the page always reloads reliably after a brief moment:
    setTimeout(() => {
      window.location.reload();
    }, 350);
  }, [isUpdating, waitingWorker]);
  const [tripConfig, setTripConfig] = useState<TripConfig>(defaultTripConfig);
  const [isWelcomeDismissed, setIsWelcomeDismissed] = useState(false);
  const [hasSeenWelcome, setHasSeenWelcome] = useState(() => {
    return localStorage.getItem('guide_welcome_seen') === 'true';
  });
  const [isMigrating, setIsMigrating] = useState(false);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const join = params.get('join') || params.get('trip');
    if (join) {
      const clean = join.trim().toUpperCase();
      try {
        localStorage.setItem('nomadic_pending_join', clean);
      } catch {}
      window.history.replaceState({}, document.title, window.location.pathname);
      return clean;
    }
    try {
      return localStorage.getItem('nomadic_pending_join');
    } catch {
      return null;
    }
  });

  // Early background prefetching for invite links to make guide load instantaneous
  useEffect(() => {
    if (pendingJoinCode) {
      useLibraryStore.getState().prefetchGuideContent(pendingJoinCode.toUpperCase()).catch(() => {});
    }
  }, [pendingJoinCode]);

  const [pendingPinInvite, setPendingPinInvite] = useState<{ code: string; meta: any } | null>(null);

  const executeJoin = useCallback(async (code: string, meta: any) => {
    if (!libraryCode) return;
    await addTripToLibrary(libraryCode, code, meta);
    useAppStore.getState().setTripCode(code);
    useUiStore.getState().setShowLibrary(false);
    useUiStore.getState().setActivePanel(null);
    if (userName && (userUid || auth.currentUser?.uid)) {
      await registerAuthor(userName, code);
    }
    setPendingJoinCode(null);
    try {
      localStorage.removeItem('nomadic_pending_join');
    } catch {}
    import('./lib/toast').then(({ showToast }) => {
      showToast(`Вы успешно присоединились к поездке «${meta.title || code}»`);
    });
  }, [libraryCode, addTripToLibrary, userName, userUid]);

  useEffect(() => {
    if (pendingJoinCode && isAuthReady && libraryCode) {
      const doJoin = async () => {
        try {
          const code = pendingJoinCode.toUpperCase();
          const meta = await fetchTripMeta(code);
          
          if (meta) {
            const currentUid = userUid || auth.currentUser?.uid;
            const isOwner = meta.ownerUid && meta.ownerUid === currentUid;

            if (meta.isLocked && !isOwner) {
              import('./lib/toast').then(({ showToast }) => {
                showToast('Создатель закрыл доступ к этой поездке для новых участников');
              });
              setPendingJoinCode(null);
              try {
                localStorage.removeItem('nomadic_pending_join');
              } catch {}
              return;
            }

            if ((meta.hasPin || meta.pinHash) && !isOwner && !isTripUnlocked(code)) {
              setPendingPinInvite({ code, meta });
              return;
            }

            await executeJoin(code, meta);
          } else {
            import('./lib/toast').then(({ showToast }) => {
              showToast(`Поездка с кодом ${code} не найдена`);
            });
            setPendingJoinCode(null);
            try {
              localStorage.removeItem('nomadic_pending_join');
            } catch {}
          }
        } catch (e) {
          console.error("Error joining trip:", e);
          setPendingJoinCode(null);
          try {
            localStorage.removeItem('nomadic_pending_join');
          } catch {}
        }
      };
      doJoin();
    }
  }, [pendingJoinCode, isAuthReady, libraryCode, fetchTripMeta, executeJoin, userUid]);

  const needsMigration = !!(userName && tripCode && !libraryCode);

  // Silent migration to libraryCode
  useEffect(() => {
    if (isAuthReady && needsMigration && !isMigrating) {
      setIsMigrating(true);
      const newLibCode = generateTripCode(); // Same format
      const doMigration = async () => {
        try {
          // Attempt to create library document first with owner metadata
          await setDoc(doc(db, 'libraries', newLibCode), { 
            createdAt: Date.now(),
            updatedAt: Date.now(),
            ownerName: userName || null,
            ownerUid: auth.currentUser?.uid || userUid || null
          }, { merge: true });
          // Link current trip
          await addTripToLibrary(newLibCode, tripCode, {
            title: tripConfig.title,
            subtitle: tripConfig.subtitle,
            accentColor: tripConfig.accentColor,
            accentColorDark: tripConfig.accentColorDark,
            author: userName,
            authorId: auth.currentUser?.uid || userUid || null
          });
          setLibraryCode(newLibCode);
        } catch (e: any) {
          console.warn("Migration failed:", e.code, e.message);
        } finally {
          setIsMigrating(false);
        }
      };
      doMigration();
    }
  }, [isAuthReady, userName, tripCode, libraryCode, isMigrating, tripConfig, setLibraryCode, addTripToLibrary, userUid]);

  // Keep library owner metadata up to date in Firestore
  useEffect(() => {
    if (!libraryCode) return;

    let isCancelled = false;
    const syncLibraryMeta = async () => {
      try {
        let currentUid = auth.currentUser?.uid || userUid;
        if (!currentUid) {
          try {
            const cred = await signInAnonymously(auth);
            currentUid = cred.user.uid;
            if (!isCancelled) setUserUid(currentUid);
          } catch (e) {
            console.warn("Auth initialization in metadata sync:", e);
          }
        }
        if (currentUid && !isCancelled) {
          const libraryRef = doc(db, 'libraries', libraryCode);
          const libSnap = await getDoc(libraryRef);
          
          // If library doesn't exist in Firestore, check if it has any trips in subcollection
          if (!libSnap.exists()) {
            const tripsSnap = await getDocs(collection(db, 'libraries', libraryCode, 'trips'));
            if (tripsSnap.empty) {
              // The library was deleted from Firestore (or never existed).
              // Do NOT recreate a deleted library! Reset stale local state.
              console.info(`Library ${libraryCode} does not exist in Firestore. Resetting local state.`);
              if (!isCancelled) {
                setLibraryCode(null);
              }
              return;
            }
          }

          const currentName = userName || useAppStore.getState().userName;
          await setDoc(libraryRef, {
            ownerUid: currentUid,
            ...(currentName ? { ownerName: currentName } : {}),
            updatedAt: Date.now()
          }, { merge: true });
        }
      } catch (err) {
        console.warn("syncLibraryMeta error:", err);
      }
    };

    syncLibraryMeta();
    return () => {
      isCancelled = true;
    };
  }, [isAuthReady, libraryCode, userName, userUid, setLibraryCode]);

  useEffect(() => {
    if (isAuthReady && tripCode && userName && (userUid || auth.currentUser?.uid)) {
      registerAuthor(userName, tripCode);
    }
  }, [isAuthReady, tripCode, userName, userUid]);

  useEffect(() => {
    if (isAuthReady && libraryCode) {
      const unsub = useLibraryStore.getState().subscribeToLibrary(libraryCode);
      return () => unsub();
    }
  }, [isAuthReady, libraryCode]);

  // Self-healing: if tripCode is active but absent from libraryTrips (e.g. after cloud library cleanup), automatically re-link it
  const isLibraryLoading = useLibraryStore((s) => s.isLibraryLoading);
  useEffect(() => {
    if (isAuthReady && libraryCode && tripCode && !isLibraryLoading) {
      const exists = libraryTrips.some(t => t.tripCode === tripCode);
      if (!exists) {
        fetchTripMeta(tripCode).then(meta => {
          if (meta) {
            addTripToLibrary(libraryCode, tripCode, meta);
          }
        }).catch(() => {});
      }
    }
  }, [isAuthReady, libraryCode, tripCode, libraryTrips, isLibraryLoading, fetchTripMeta, addTripToLibrary]);

  useEffect(() => {
    // Only manage browser history on mobile touch devices (for Android hardware back button / iOS edge gestures)
    // On desktop, the side panel is a docked workspace tool that should NEVER touch browser history or trigger scroll jumps
    if (!isDesktop && activeNoteSection) {
      window.history.pushState({ panel: 'note-thread' }, '');
    }

    const handlePopState = (e: PopStateEvent) => {
      if (!isDesktop) {
        if (!e.state || e.state.panel !== 'note-thread') {
          const currentNoteSection = useUiStore.getState().activeNoteSection;
          if (currentNoteSection) {
            document.body.classList.add('disable-transitions');
            useUiStore.getState().setActiveNoteSection(null);
            setTimeout(() => {
              document.body.classList.remove('disable-transitions');
            }, 50);
          }
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [activeNoteSection, isDesktop]);



  useEffect(() => {
    const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!key) {
      useAppStore.getState().setMapProvider('leaflet');
      return;
    }

    // Set a timeout to switch to Leaflet if Google Maps SDK takes too long to load (e.g. slow network/VPN issues)
    // Only start the timeout once the map panel is opened and the SDK script is actually injected.
    let sdkTimeout: ReturnType<typeof setTimeout> | undefined;
    if (hasMapBeenOpened) {
      sdkTimeout = setTimeout(() => {
        if (!(window as any).google?.maps) {
          console.warn('Google Maps SDK load timeout, switching to fallback map provider.');
          useAppStore.getState().setMapProvider('leaflet');
        }
      }, 7500);
    }

    // Proactively check map
    (window as any).gm_authFailure = () => {
      useAppStore.getState().setMapProvider('leaflet');
      if (sdkTimeout) clearTimeout(sdkTimeout);
    };

    const handleGlobalError = (event: ErrorEvent | PromiseRejectionEvent) => {
      const msg = 'message' in event ? event.message : (event.reason ? String(event.reason) : '');
      const filename = 'filename' in event ? event.filename : '';
      const targetSrc = (event.target && (event.target as any).src) ? (event.target as any).src : '';
      
      if (
        (typeof msg === 'string' && (
          msg.includes('Maps Demo Key') || 
          msg.includes('Google Maps JavaScript API') || 
          msg.includes('gm_authFailure') ||
          msg.includes('quota') ||
          msg.includes('Script error.')
        ) && (filename.includes('maps.googleapis.com') || targetSrc.includes('maps.googleapis.com') || msg.includes('Maps Demo Key'))) ||
        targetSrc.includes('maps.googleapis.com') || filename.includes('maps.googleapis.com')
      ) {
        useAppStore.getState().setMapProvider('leaflet');
        clearTimeout(sdkTimeout);
      }
    };

    window.addEventListener('error', handleGlobalError, true);
    window.addEventListener('unhandledrejection', handleGlobalError);

    const originalConsoleError = console.error;
    console.error = function(...args) {
      const msg = args.join(' ');
      if (typeof msg === 'string' && (msg.includes('Maps Demo Key') || msg.includes('Google Maps JavaScript API error') || msg.includes('quota'))) {
        useAppStore.getState().setMapProvider('leaflet');
        if (sdkTimeout) clearTimeout(sdkTimeout);
        return;
      }
      originalConsoleError.apply(console, args);
    };

    return () => {
      if (sdkTimeout) clearTimeout(sdkTimeout);
      delete (window as any).gm_authFailure;
      window.removeEventListener('error', handleGlobalError, true);
      window.removeEventListener('unhandledrejection', handleGlobalError);
      console.error = originalConsoleError;
    };
  }, [hasMapBeenOpened]);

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
      // Check if a worker is already waiting upon registration
      if (registration.waiting && navigator.serviceWorker.controller) {
        setWaitingWorker(registration.waiting);
        setUpdateAvailable(true);
      }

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
    }).catch((error) => console.warn('Service Worker registration failed:', error));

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
    if (tripCode) {
      const activeTrip = libraryTrips.find(t => t.tripCode === tripCode);
      if (activeTrip && activeTrip.meta) {
        document.title = activeTrip.meta.title || tripConfig.title;
        document.documentElement.style.setProperty('--accent-color-light', activeTrip.meta.accentColor || tripConfig.accentColor);
        document.documentElement.style.setProperty('--accent-color-dark', activeTrip.meta.accentColorDark || tripConfig.accentColorDark);
      }
    }
  }, [tripCode, libraryTrips, tripConfig]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserUid(user.uid);
        setAuthReady(true);
      } else {
        setUserUid(null);
        signInAnonymously(auth).catch((error) => {
          console.warn('Auth error:', error);
          if (error.code === 'auth/admin-restricted-operation' || error.code === 'auth/operation-not-allowed') {
            import('./lib/toast').then(({ showToast }) => {
              showToast('Ошибка: включите Anonymous Auth в Firebase Console');
            });
          }
          setAuthReady(true);
        });
      }
    });
    return unsubscribe;
  }, [setAuthReady, setUserUid]);

  useEffect(() => {
    if (isAuthReady && tripCode) return subscribeToTripData(tripCode);
  }, [isAuthReady, tripCode, subscribeToTripData]);

  const { fetchGuideContent } = useLibraryStore();

  // Load guide content when trip code is available (offline-first with IndexedDB/localStorage)
  useEffect(() => {
    if (!isAuthReady || !tripCode) return;
    
    let isCancelled = false;

    const loadContent = async () => {
      setGuideLoadError(false);

        // 1. Fast path: load cached guide if available (offline-first)
      let cached: string | null = null;
      try {
        cached = await getCachedGuide(tripCode);
        if (!isCancelled && cached) {
          setGuideContent(cached);
          setIsLoadingGuide(false);
          setCachedOfflineReady(tripCode, true);
          if (!getCachedTripInfo(tripCode)) {
            cacheTripInfo(tripCode, extractTripInfo(cached));
          }
        } else if (!isCancelled) {
          setIsLoadingGuide(true);
        }
      } catch {
        if (!isCancelled) setIsLoadingGuide(true);
      }

      // 2. Fresh fetch from Firestore
      try {
        const remoteContent = await fetchGuideContent(tripCode);
        if (isCancelled) return;

        if (remoteContent) {
          if (cached && remoteContent !== cached) {
            showToast('Путеводитель обновлён');
          }
          setGuideContent(remoteContent);
          await setCachedGuide(tripCode, remoteContent);
          setCachedOfflineReady(tripCode, true);
          cacheTripInfo(tripCode, extractTripInfo(remoteContent));
        } else if (!cached) {
          throw new Error('Guide content not found in database');
        }
      } catch (error) {
        console.warn("Guide load error", error);
        if (!isCancelled && !cached) {
          setGuideLoadError(true);
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingGuide(false);
        }
      }
    };

    loadContent();
    return () => {
      isCancelled = true;
    };
  }, [isAuthReady, tripCode, fetchGuideContent, guideRefreshTrigger]);

  // Фоновый прогрев кэша метаданных поездок (tripInfoCache), чтобы первый переход
  // в «Библиотеку» рендерил карточки сразу в целевых секциях без перескока.
  useEffect(() => {
    if (libraryTrips.length === 0) return;
    libraryTrips.forEach((t) => {
      const code = t.tripCode;
      getCachedGuide(code).then((md) => {
        setCachedOfflineReady(code, !!md);
        if (md && !getCachedTripInfo(code)) {
          cacheTripInfo(code, extractTripInfo(md));
        }
      }).catch(() => {});
    });
  }, [libraryTrips]);

  // Prefetch dynamic chunks: immediately prefetch the library chunk, and defer heavier panels
  useEffect(() => {
    import('./components/library/LibraryScreen');
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showLibrary && tripCode) {
        setShowLibrary(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLibrary, tripCode, setShowLibrary]);

  return (
    <div className="min-h-[100dvh] w-full max-w-full relative">
      <AnimatePresence mode="wait">
        {!isAuthReady ? (
          <motion.div 
            key="loader"
            {...backdropFade}
            className="min-h-[100dvh] flex flex-col items-center justify-center bg-[var(--bg-color)] text-[var(--text-color)] p-6 z-10 transform-gpu will-change-[transform,opacity]"
          >
            <CompassLoader size="lg" className="mb-4" />
            <p className="text-[var(--text-muted)] font-medium">Синхронизация…</p>
          </motion.div>
        ) : libraryCode && !tripCode ? (
          <motion.div
            key="library-standalone"
            {...backdropFade}
            className="min-h-[100dvh] bg-[var(--bg-color)] z-10 transform-gpu"
          >
            <ErrorBoundary>
              <Suspense fallback={<div className="min-h-[100dvh] flex items-center justify-center bg-[var(--bg-color)]"><CompassLoader size="lg" /></div>}>
                <LibraryScreen />
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        ) : (
          <div 
            key="guide-container"
            className="min-h-[100dvh] bg-[var(--bg-color)] text-[var(--text-color)]"
          >
            <MiniMap />
            <ScrollToTop />
            {tripCode && (
              <>
                <TopNav />
                <BottomNav />
                <SidePanel title={activePanel ? PANEL_TITLES[activePanel] : ''}>
                  <ErrorBoundary>
                    <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-[var(--bg-color)] h-full"><CompassLoader size="md" /></div>}>
                      <AnimatePresence mode="wait" initial={false}>
                        {displayPanel && displayPanel !== 'map' && (
                          <motion.div
                            key={displayPanel}
                            {...panelSectionFade}
                            className="flex-1 flex flex-col min-h-0 overflow-hidden"
                          >
                            {displayPanel === 'toc' && <TocPanel />}
                            {displayPanel === 'search' && <SearchPanel />}
                            {displayPanel === 'bookmarks' && <BookmarksPanel />}
                            {displayPanel === 'notes' && <NotesPanel />}
                            {displayPanel === 'weather' && <WeatherPanel />}
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {hasMapBeenOpened && (
                        <div style={{ display: displayPanel === "map" ? 'flex' : 'none', flex: 1, minHeight: 0 }}>
                          <MapPanel />
                        </div>
                      )}
                    </Suspense>
                  </ErrorBoundary>
                </SidePanel>
              </>
            )}
            <main 
              style={{ paddingTop: tripCode ? 'var(--header-height)' : 0 }} 
              className={tripCode ? `guide-main-content ${activePanel !== null ? 'panel-open' : ''} ${activePanel === 'map' && isMapExpanded ? 'map-expanded' : ''}` : 'w-full max-w-full relative'}
            >
              {/* Floating Update Notification (two-level spring architecture) */}
              <div className="fixed top-[calc(4.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[350] pointer-events-none flex justify-center w-full max-w-md sm:max-w-lg px-3 sm:px-4">
                <AnimatePresence>
                  {updateAvailable && (
                    <motion.div
                      layout="position"
                      {...bannerTop}
                      className="pointer-events-auto isolate transform-gpu will-change-[transform,opacity] bg-[var(--surface-color)] border border-[var(--accent-color)]/40 text-[var(--text-color)] px-3 sm:px-4 py-2.5 sm:py-3 rounded-2xl shadow-xl flex items-center justify-between gap-2 sm:gap-4 w-full"
                    >
                      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
                        <div className="w-2 h-2 rounded-full bg-[var(--accent-color)] animate-pulse shrink-0" />
                        <span className="text-xs sm:text-sm font-medium whitespace-nowrap text-[var(--text-color)]">Доступно обновление</span>
                      </div>
                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={handleUpdateApp}
                          className="bg-[var(--accent-color)] text-white min-w-[96px] sm:min-w-[110px] justify-center px-2.5 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold hover:opacity-90 active:scale-95 transition-all cursor-pointer border-none flex items-center gap-1.5 shadow-sm disabled:opacity-85 select-none"
                        >
                          {isUpdating ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span className="whitespace-nowrap">Обновление…</span>
                            </>
                          ) : (
                            <span className="whitespace-nowrap">Обновить</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setUpdateAvailable(false)}
                          className="text-[var(--text-muted)] hover:text-[var(--text-color)] p-1 rounded-lg transition-colors cursor-pointer shrink-0"
                          aria-label="Закрыть уведомление"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {isLoadingGuide ? (
                <div className="flex flex-col items-center justify-center py-20">
                  <CompassLoader size="lg" className="mb-4" />
                  <p className="text-[var(--text-muted)] font-medium">Загрузка путеводителя…</p>
                </div>
              ) : guideLoadError && !guideContent ? (
                <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
                  <AlertCircle className="w-10 h-10 text-red-500 mb-3" />
                  <h2 className="text-lg font-bold mb-1">Не удалось загрузить путеводитель</h2>
                  <p className="text-sm text-[var(--text-muted)] max-w-sm mb-4">
                    Проверьте интернет-соединение или повторите попытку.
                  </p>
                  <button
                    type="button"
                    onClick={() => useAppStore.getState().triggerGuideRefresh()}
                    className="px-4 py-2 bg-[var(--accent-color)] text-white rounded-lg text-sm font-semibold hover:opacity-90 active:scale-95 transition-all cursor-pointer border-none"
                  >
                    Попробовать снова
                  </button>
                </div>
              ) : (
                <MarkdownReader content={guideContent} />
              )}
            </main>

            {/* Modal / Overlay: Full-screen Library Screen when opened from an active guide */}
            <AnimatePresence>
              {showLibrary && tripCode && (
                <motion.div
                  key="library-overlay"
                  {...screenOverlay}
                  className="fixed inset-0 z-[250] bg-[var(--bg-color)] overflow-y-auto transform-gpu"
                >
                  <ErrorBoundary>
                    <Suspense fallback={<div className="min-h-screen bg-[var(--bg-color)]" />}>
                      <LibraryScreen />
                    </Suspense>
                  </ErrorBoundary>
                </motion.div>
              )}
            </AnimatePresence>
            
            {!libraryCode && !needsMigration && !isMigrating && !hasSeenWelcome && (
              <WelcomeScreen 
                isInvite={!!pendingJoinCode}
                onStart={() => {
                  localStorage.setItem('guide_welcome_seen', 'true');
                  setHasSeenWelcome(true);
                }} 
              />
            )}
            {!libraryCode && !needsMigration && !isWelcomeDismissed && !isMigrating && hasSeenWelcome && (
              <LibrarySetupModal 
                onDismiss={() => {
                  setIsWelcomeDismissed(true);
                  setPendingJoinCode(null);
                  try {
                    localStorage.removeItem('nomadic_pending_join');
                  } catch {}
                }} 
                pendingJoinCode={pendingJoinCode} 
              />
            )}

            <AnimatePresence>
              {tripCode && !userName && isAuthReady && <UserNamePromptModal />}
            </AnimatePresence>
            
            {pendingPinInvite && (
              <TripPinModal
                isOpen={!!pendingPinInvite}
                tripCode={pendingPinInvite.code}
                tripTitle={pendingPinInvite.meta.title}
                storedPinHash={pendingPinInvite.meta.pinHash || ''}
                onSuccess={() => {
                  const invite = pendingPinInvite;
                  setPendingPinInvite(null);
                  executeJoin(invite.code, invite.meta);
                }}
                onCancel={() => {
                  setPendingPinInvite(null);
                  setPendingJoinCode(null);
                  try {
                    localStorage.removeItem('nomadic_pending_join');
                  } catch {}
                }}
              />
            )}

            <InstallBanner />
          </div>
        )}
      </AnimatePresence>
      <ToastContainer />
    </div>
  );
}

export default App;

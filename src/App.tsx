import { useEffect, useState, useCallback, useRef, Suspense, lazy } from 'react';
import { Loader2, AlertCircle, X } from 'lucide-react';
import { CompassLoader } from './components/common/CompassLoader';
import { vibrate } from './lib/haptics';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, setDoc, getDoc, collection, getDocs, arrayUnion, onSnapshot } from 'firebase/firestore';
import { auth, db, signInAnonymously } from './lib/firebase';
import { defaultTripConfig, loadTripConfig, TripConfig } from './lib/tripConfig';
import { useAppStore, registerAuthor, persistTripAccentsSync, applyStoredTripAccentsSync } from './store/useAppStore';
import { useUiStore, PanelType } from './store/useUiStore';
import { useDataStore } from './store/useDataStore';
import {
  useLibraryStore,
  isDeletedTripCode,
  isTripOwnerByMeta,
  getLocalGuideVersionSync,
  setLocalGuideVersionSync,
} from './store/useLibraryStore';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { getCachedGuide, getCachedGuideSync, setCachedGuide } from './lib/guideCache';
import { showToast } from './lib/toast';
import { TopNav } from './components/layout/TopNav';
import { InstallBanner } from './components/layout/InstallBanner';
import { ToastContainer } from './components/layout/ToastContainer';
import { BottomNav } from './components/layout/BottomNav';
import { MiniMap } from './components/layout/MiniMap';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { FloatingSectionToast } from './components/layout/FloatingSectionToast';
import { MarkdownReader, preparseGuideContent } from './components/guide/MarkdownReader';
import { SidePanel } from './components/modals/SidePanel';
import { TocPanel } from './components/modals/TocPanel';
import { BookmarksPanel } from './components/modals/BookmarksPanel';
import { NotesPanel } from './components/modals/NotesPanel';
import { SearchPanel } from './components/modals/SearchPanel';
import { WeatherPanel } from './components/modals/WeatherPanel';

const PANEL_CHUNK_WARMERS: Record<Exclude<PanelType, null>, Promise<unknown>> = {
  toc: Promise.resolve(),
  bookmarks: Promise.resolve(),
  notes: Promise.resolve(),
  search: Promise.resolve(),
  map: import('./components/modals/MapPanel'),
  weather: Promise.resolve(),
};

const MapPanel = lazy(() => import('./components/modals/MapPanel').then(m => ({ default: m.MapPanel })));
const libraryScreenPromise = import('./components/library/LibraryScreen');
const LibraryScreen = lazy(() => libraryScreenPromise.then(m => ({ default: m.LibraryScreen })));

import { LibrarySetupModal } from './components/modals/LibrarySetupModal';
import { WelcomeScreen } from './components/modals/WelcomeScreen';
import { UserNamePromptModal } from './components/modals/UserNamePromptModal';
import { useMobileGestures } from './hooks/useMobileGestures';
import { useIsDesktop } from './hooks/useIsDesktop';
import { useLayoutScrollAnchor } from './hooks/useLayoutScrollAnchor';
import { resetScrollLockPosition } from './hooks/useScrollLock';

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
import { AuthModal } from './components/modals/AuthModal';
import {
  syncUserAccountAndLibrary,
  syncAuthorNotesAcrossTrips,
  detectPrimaryProvider,
  resolveUserPhotoUrl,
  resolveUserEmail,
  applyEmailVerificationCode,
} from './lib/authSync';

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

  const {
    isAuthReady,
    setAuthReady,
    setUserUid,
    libraryCode,
    setLibraryCode,
    tripCode,
    userName,
    userUid,
    isAnonymous,
    guideRefreshTrigger,
  } = useAppStore();
  const activePanel = useUiStore((s) => s.activePanel);
  const activeNoteSection = useUiStore((s) => s.activeNoteSection);
  const isMapExpanded = useUiStore((s) => s.isMapExpanded);
  const showLibrary = useUiStore((s) => s.showLibrary);
  const setShowLibrary = useUiStore((s) => s.setShowLibrary);
  const [hasMapBeenOpened, setHasMapBeenOpened] = useState(false);

  // Контент панели живёт на 380мс дольше, чем activePanel, —
  // чтобы тело панели не пустело во время анимации закрытия.
  const [displayPanel, setDisplayPanel] = useState<PanelType | null>(activePanel);
  const [prevActivePanel, setPrevActivePanel] = useState<PanelType>(activePanel);
  const [panelSessionId, setPanelSessionId] = useState(0);

  if (activePanel !== prevActivePanel) {
    const wasClosed = prevActivePanel === null;
    setPrevActivePanel(activePanel);
    if (activePanel !== null) {
      setDisplayPanel(activePanel);
      if (wasClosed) {
        setPanelSessionId((s) => s + 1);
      }
      if (activePanel === 'map' && !hasMapBeenOpened) {
        setHasMapBeenOpened(true);
      }
    }
  }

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
    if (activePanel !== null) return;
    const timer = setTimeout(() => setDisplayPanel(null), 380);
    return () => clearTimeout(timer);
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
  const [contentTripCode, setContentTripCode] = useState<string | null>(() => tripCode);
  const [guideContent, setGuideContent] = useState<string>(() => getCachedGuideSync(tripCode) || '');
  const [isLoadingGuide, setIsLoadingGuide] = useState<boolean>(() =>
    Boolean(tripCode && !getCachedGuideSync(tripCode))
  );
  const [guideLoadError, setGuideLoadError] = useState(false);

  // Синхронное переключение текста гайда в том же кадре рендера при смене tripCode,
  // чтобы новая шапка TripHero никогда не рендерилась поверх старого текста предыдущей поездки
  if (tripCode !== contentTripCode) {
    setContentTripCode(tripCode);
    const syncCached = getCachedGuideSync(tripCode);
    if (syncCached) {
      setGuideContent(syncCached);
      setIsLoadingGuide(false);
      setGuideLoadError(false);
    } else {
      setGuideContent('');
      setIsLoadingGuide(Boolean(tripCode));
      setGuideLoadError(false);
    }
  }

  // При любой смене активного путеводителя (из библиотеки, модалки PIN, создания поездки или кросс-девайс синка)
  // гарантированно сбрасываем скролл документа и сохранённую позицию useScrollLock в начало (0px)
  const prevScrollTripCodeRef = useRef<string | null>(tripCode);
  useEffect(() => {
    if (prevScrollTripCodeRef.current !== tripCode) {
      prevScrollTripCodeRef.current = tripCode;
      resetScrollLockPosition();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [tripCode]);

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
            const isOwner = isTripOwnerByMeta(meta, currentUid, useAppStore.getState().linkedUids, userName);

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

  // Keep library owner metadata up to date in Firestore (strictly after Firebase Auth state is resolved)
  useEffect(() => {
    if (!isAuthReady || !libraryCode) return;

    let isCancelled = false;
    const syncLibraryMeta = async () => {
      try {
        const currentUid = auth.currentUser?.uid || userUid;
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

          const libData = libSnap.exists() ? libSnap.data() : {};
          const existingOwnerUid = typeof libData?.ownerUid === 'string' ? libData.ownerUid : null;
          const existingOwnerName = typeof libData?.ownerName === 'string' ? libData.ownerName : null;
          const existingLinked = Array.isArray(libData?.linkedUids) ? (libData.linkedUids as string[]) : [];
          const appStore = useAppStore.getState();
          const mergedUids = Array.from(
            new Set(
              [
                ...(appStore.linkedUids || []),
                ...existingLinked,
                ...(existingOwnerUid ? [existingOwnerUid] : []),
                currentUid,
              ].filter((id): id is string => typeof id === 'string' && id.length > 0)
            )
          );
          appStore.setLinkedUids(mergedUids);

          if (libData && typeof libData.lastActiveTripCode === 'string' && libData.lastActiveTripCode.trim()) {
            const remoteLibTrip = libData.lastActiveTripCode.trim();
            if (!isDeletedTripCode(remoteLibTrip)) {
              const remoteLibTs =
                typeof libData.lastActiveTripUpdatedAt === 'number'
                  ? libData.lastActiveTripUpdatedAt
                  : typeof libData.updatedAt === 'number'
                    ? libData.updatedAt
                    : undefined;
              appStore.applyRemoteAppSettings({
                lastActiveTripCode: remoteLibTrip,
                lastActiveTripUpdatedAt: remoteLibTs,
              });
            }
          }

          const currentName = userName || appStore.userName;
          const targetOwnerUid = existingOwnerUid || currentUid;
          const hasNewLinkedUids = mergedUids.some((id) => !existingLinked.includes(id));
          const missingLibActiveTrip = Boolean(appStore.tripCode && !libData?.lastActiveTripCode);
          const needsLibraryWrite =
            !libSnap.exists() ||
            existingOwnerUid !== targetOwnerUid ||
            Boolean(currentName && existingOwnerName !== currentName) ||
            hasNewLinkedUids ||
            missingLibActiveTrip;

          if (needsLibraryWrite) {
            const now = Date.now();
            await setDoc(libraryRef, {
              ownerUid: targetOwnerUid,
              linkedUids: arrayUnion(...mergedUids),
              ...(currentName ? { ownerName: currentName } : {}),
              ...(missingLibActiveTrip && appStore.tripCode
                ? {
                    lastActiveTripCode: appStore.tripCode,
                    lastActiveTripUpdatedAt: appStore.lastActiveTripUpdatedAt || now,
                  }
                : {}),
              updatedAt: now
            }, { merge: true });
          }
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

  // Live-синхронизация профиля пользователя users/{uid} между устройствами в реальном времени
  useEffect(() => {
    if (!isAuthReady || !userUid || isAnonymous) return;

    const userRef = doc(db, 'users', userUid);
    const unsubUserDoc = onSnapshot(
      userRef,
      (snap) => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        const data = snap.data();
        const remoteTripCode =
          typeof data.lastActiveTripCode === 'string' &&
          data.lastActiveTripCode.trim() &&
          !isDeletedTripCode(data.lastActiveTripCode.trim())
            ? data.lastActiveTripCode.trim()
            : undefined;
        const remoteTripTs =
          typeof data.lastActiveTripUpdatedAt === 'number'
            ? data.lastActiveTripUpdatedAt
            : typeof data.updatedAt === 'number'
              ? data.updatedAt
              : undefined;

        useAppStore.getState().applyRemoteAppSettings({
          ...(data.theme === 'light' || data.theme === 'dark' ? { theme: data.theme } : {}),
          ...(typeof data.readingFontSize === 'string' ? { readingFontSize: data.readingFontSize } : {}),
          ...(remoteTripCode
            ? { lastActiveTripCode: remoteTripCode, lastActiveTripUpdatedAt: remoteTripTs }
            : {}),
          ...(typeof data.userName === 'string' && data.userName.trim() ? { userName: data.userName.trim() } : {}),
          ...(typeof data.userColor === 'string' && data.userColor ? { userColor: data.userColor } : {}),
          ...(typeof data.avatarPreset === 'string' && data.avatarPreset ? { userAvatarPreset: data.avatarPreset } : {}),
          ...(typeof data.photoURL === 'string' ? { userPhotoUrl: data.photoURL } : {}),
        });
      },
      () => {
        // ignore profile listener errors
      }
    );

    return () => unsubUserDoc();
  }, [isAuthReady, userUid, isAnonymous]);

  useEffect(() => {
    const activeUid = auth.currentUser?.uid || userUid;
    if (isAuthReady && tripCode && userName && activeUid) {
      registerAuthor(userName, tripCode)
        .then((ok) => {
          if (ok) {
            const st = useAppStore.getState();
            return syncAuthorNotesAcrossTrips({
              uid: activeUid,
              linkedUids: st.linkedUids,
              rebindAuthorIdToUid: !st.isAnonymous,
              userName,
              photoUrl: st.userPhotoUrl || resolveUserPhotoUrl(auth.currentUser),
              avatarPreset: st.userAvatarPreset,
              tripCodes: [tripCode],
            });
          }
        })
        .catch(() => {});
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
    if (isAuthReady && libraryCode && tripCode && !isLibraryLoading && !isDeletedTripCode(tripCode)) {
      const exists = libraryTrips.some(t => t.tripCode === tripCode);
      if (!exists) {
        fetchTripMeta(tripCode).then(meta => {
          if (meta && !isDeletedTripCode(tripCode)) {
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
      // Применяем глобальный конфиг по умолчанию (Китай) ТОЛЬКО если сейчас не открыта конкретная поездка
      const currentCode = useAppStore.getState().tripCode;
      if (!currentCode) {
        document.title = config.title;
        document.documentElement.style.setProperty('--accent-color-light', config.accentColor);
        document.documentElement.style.setProperty('--accent-color-dark', config.accentColorDark);
        document.documentElement.style.setProperty('--trip-accent', config.accentColor);
        document.documentElement.style.setProperty('--trip-accent-dark', config.accentColorDark);
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tripCode) return;

    const hasRestoredAccents = applyStoredTripAccentsSync(tripCode);
    const activeTrip = libraryTrips.find((t) => t.tripCode === tripCode);
    const cachedInfo = getCachedTripInfo(tripCode) || (guideContent ? extractTripInfo(guideContent) : null);
    const tripTitle = activeTrip?.meta.title || cachedInfo?.title;
    if (tripTitle) {
      document.title = tripTitle;
    }

    const setCssAccents = (light: string, dark: string) => {
      document.documentElement.style.setProperty('--accent-color-light', light);
      document.documentElement.style.setProperty('--accent-color-dark', dark);
      document.documentElement.style.setProperty('--trip-accent', light);
      document.documentElement.style.setProperty('--trip-accent-dark', dark);
      persistTripAccentsSync(tripCode, light, dark);
    };

    const light = activeTrip?.meta.accentColor;
    const dark = activeTrip?.meta.accentColorDark;

    if (light && dark) {
      setCssAccents(light, dark);
      // Если в метаданных случайно остался дефолтный терракотовый (#c1440e) при создании гайда другой страны (например, Италия),
      // проверяем палитру страны и автоматически исправляем цвет на фирменный
      if (light.toLowerCase() === '#c1440e' && (tripTitle || cachedInfo?.route?.length)) {
        import('./lib/countryPalette').then(({ detectCountryPalette }) => {
          const match = detectCountryPalette({ title: tripTitle, route: cachedInfo?.route || undefined });
          if (match && match.light.toLowerCase() !== '#c1440e') {
            setCssAccents(match.light, match.dark);
            useLibraryStore.getState().updateTripMeta(tripCode, {
              accentColor: match.light,
              accentColorDark: match.dark,
            }).catch(() => {});
          }
        }).catch(() => {});
      }
      return;
    }

    // Если есть light, но нет dark — НЕ подставляем дефолтный терракотовый Китай!
    if (light && !dark) {
      setCssAccents(light, light);
      import('./lib/countryPalette').then(({ detectCountryPalette }) => {
        const match = detectCountryPalette({ title: tripTitle, route: cachedInfo?.route || undefined });
        if (match?.dark) {
          setCssAccents(light, match.dark);
        }
      }).catch(() => {});
      return;
    }

    // Пока метаданные поездки и текст ещё грузятся из облака, не перебиваем тему дефолтным терракотовым Китаем
    if (!tripTitle && (!cachedInfo?.route || cachedInfo.route.length === 0)) {
      return;
    }

    // Ни light, ни dark не заданы в meta: распознаём по названию страны или маршруту
    import('./lib/countryPalette').then(({ detectCountryPalette }) => {
      const match = detectCountryPalette({ title: tripTitle, route: cachedInfo?.route || undefined });
      if (match) {
        setCssAccents(match.light, match.dark);
      } else if (!hasRestoredAccents) {
        setCssAccents(tripConfig.accentColor, tripConfig.accentColorDark);
      }
    }).catch(() => {
      if (!hasRestoredAccents) {
        setCssAccents(tripConfig.accentColor, tripConfig.accentColorDark);
      }
    });
  }, [tripCode, libraryTrips, tripConfig, guideContent]);

  // Подтверждение email по обратной ссылке (?mode=verifyEmail&oobCode=...): применяем код один раз при старте
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oobCode = params.get('oobCode');
    if (params.get('mode') === 'verifyEmail' && oobCode) {
      window.history.replaceState({}, '', window.location.pathname);
      applyEmailVerificationCode(oobCode).then((ok) => {
        showToast(
          ok
            ? 'Email подтверждён — спасибо!'
            : 'Ссылка подтверждения недействительна или устарела. Отправьте письмо заново в настройках аккаунта.'
        );
      });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUserUid(user.uid);
        useAppStore.getState().setAuthAccount({
          uid: user.uid,
          email: resolveUserEmail(user),
          photoUrl: resolveUserPhotoUrl(user),
          provider: detectPrimaryProvider(user),
          isAnonymous: user.isAnonymous,
          emailVerified: user.isAnonymous ? null : user.emailVerified,
        });
        if (!user.isAnonymous) {
          // If libraryCode is already hydrated locally, mark auth ready immediately and sync in background
          if (useAppStore.getState().libraryCode) {
            setAuthReady(true);
            syncUserAccountAndLibrary(user).catch(() => {});
          } else {
            syncUserAccountAndLibrary(user).finally(() => {
              setAuthReady(true);
            });
          }
        } else {
          setAuthReady(true);
        }
      } else {
        setUserUid(null);
        useAppStore.getState().setAuthAccount({
          uid: null,
          email: null,
          photoUrl: null,
          provider: null,
          isAnonymous: true,
          emailVerified: null,
        });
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
  const lastGuideRefreshTriggerRef = useRef(guideRefreshTrigger);

  // Load guide content when trip code is available (offline-first with IndexedDB/localStorage)
  useEffect(() => {
    if (!isAuthReady || !tripCode) return;
    
    let isCancelled = false;
    const isExplicitRefresh = guideRefreshTrigger !== lastGuideRefreshTriggerRef.current;
    lastGuideRefreshTriggerRef.current = guideRefreshTrigger;

    const loadContent = async () => {
      setGuideLoadError(false);

      // 1. Fast path: load cached guide if available (offline-first)
      let cached: string | null = getCachedGuideSync(tripCode);
      try {
        if (!cached) {
          cached = await getCachedGuide(tripCode);
        }
        if (!isCancelled && cached) {
          setGuideContent((prev) => (prev === cached ? prev : cached!));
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

      // Защита от лишних обращений к облаку:
      // Если гайд уже в локальном кэше, его локальная версия актуальна относительно `meta.guideUpdatedAt`,
      // и это не принудительное обновление после правки (`isExplicitRefresh`), пропускаем скачивание чанков `guideContent`.
      // Любое изменение гайда на втором устройстве мгновенно придёт через легковесный `onSnapshot` на `trips/{tripCode}/meta/info`.
      const activeTripMeta = useLibraryStore.getState().libraryTrips.find((t) => t.tripCode === tripCode)?.meta;
      const remoteGuideTs = activeTripMeta?.guideUpdatedAt || 0;
      const localGuideTs = getLocalGuideVersionSync(tripCode);
      if (cached && !isExplicitRefresh && remoteGuideTs > 0 && localGuideTs >= remoteGuideTs) {
        return;
      }

      // 2. Fresh fetch from Firestore
      try {
        const remoteContent = await fetchGuideContent(tripCode);
        if (isCancelled) return;

        if (remoteContent) {
          const hasChanged = !cached || remoteContent !== cached;
          if (cached && hasChanged) {
            showToast('Путеводитель обновлён');
          }
          if (hasChanged) {
            setGuideContent((prev) => (prev === remoteContent ? prev : remoteContent));
            await setCachedGuide(tripCode, remoteContent);
          }
          setCachedOfflineReady(tripCode, true);
          setLocalGuideVersionSync(tripCode, remoteGuideTs || Date.now());
          if (hasChanged || !getCachedTripInfo(tripCode)) {
            cacheTripInfo(tripCode, extractTripInfo(remoteContent));
          }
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

  // Фоновый ленивый прогрев текстов, метаданных и распарсенных React-деревьев всех путеводителей библиотеки,
  // чтобы переключение даже на самые объёмные поездки (например, «Китай» 92 КБ / 190 заголовков) происходило мгновенно без фризов.
  useEffect(() => {
    if (!isAuthReady || libraryTrips.length === 0) return;
    let isCancelled = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const warmAllGuides = async () => {
      const codesToPreload: string[] = [];

      // 1. Быстрый проход по локальному IndexedDB (поднимает все сохранённые гайды в memoryGuideCache)
      await Promise.all(
        libraryTrips.map(async (t) => {
          const code = t.tripCode;
          try {
            const md = await getCachedGuide(code);
            if (md) {
              setCachedOfflineReady(code, true);
              if (!getCachedTripInfo(code)) {
                cacheTripInfo(code, extractTripInfo(md));
              }
            }
            if (code !== tripCode) {
              codesToPreload.push(code);
            }
          } catch {
            if (code !== tripCode) codesToPreload.push(code);
          }
        })
      );

      if (isCancelled || codesToPreload.length === 0) return;

      // 2. Поочерёдная фоновая подгрузка и пре-парсинг (marked + DOMPurify + html-react-parser) в idle-окнах
      const preloadNext = (index: number) => {
        if (isCancelled || index >= codesToPreload.length) return;
        idleTimer = setTimeout(async () => {
          if (isCancelled) return;
          const code = codesToPreload[index];
          try {
            const md = await useLibraryStore.getState().prefetchGuideContent(code);
            if (!isCancelled && md) {
              preparseGuideContent(md, true);
            }
          } catch {
            // ignore background prefetch errors
          }
          preloadNext(index + 1);
        }, 180);
      };

      preloadNext(0);
    };

    warmAllGuides();

    return () => {
      isCancelled = true;
      if (idleTimer) clearTimeout(idleTimer);
    };
  }, [isAuthReady, libraryTrips, tripCode]);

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
            <div className="relative mb-5 flex items-center justify-center">
              <div className="absolute w-20 h-20 rounded-full bg-[var(--accent-color)]/10 blur-xl animate-pulse" />
              <CompassLoader size="xl" className="relative z-10 drop-shadow-sm" />
            </div>
            <h2 className="font-serif font-bold text-xl tracking-tight text-[var(--text-color)] mb-1">Nomadic</h2>
            <p className="text-xs font-medium text-[var(--text-muted)] tracking-wide">Подключение к библиотеке…</p>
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
            <FloatingSectionToast />
            {tripCode && (
              <>
                <TopNav />
                <BottomNav />
                <SidePanel title={activePanel ? PANEL_TITLES[activePanel] : ''}>
                  <ErrorBoundary>
                    <Suspense fallback={<div className="flex-1 flex items-center justify-center bg-[var(--bg-color)] h-full"><CompassLoader size="md" /></div>}>
                      <AnimatePresence key={panelSessionId} mode="wait" initial={false}>
                        {displayPanel && displayPanel !== 'map' && (
                          <motion.div
                            key={displayPanel}
                            {...panelSectionFade}
                            className="absolute inset-0 z-10 flex flex-col min-h-0 overflow-hidden bg-[var(--bg-color)]"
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
                        <div
                          aria-hidden={displayPanel !== 'map'}
                          className={`absolute inset-0 flex flex-col min-h-0 bg-[var(--bg-color)] transition-opacity duration-150 ease-out ${
                            displayPanel === 'map'
                              ? 'opacity-100 visible pointer-events-auto z-20'
                              : 'opacity-0 invisible pointer-events-none z-0'
                          }`}
                        >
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
                <div className="flex flex-col items-center justify-center min-h-[60vh] py-24 px-4 text-center">
                  <div className="relative mb-5 flex items-center justify-center">
                    <div className="absolute w-20 h-20 rounded-full bg-[var(--accent-color)]/10 blur-xl animate-pulse" />
                    <CompassLoader size="xl" className="relative z-10" />
                  </div>
                  <h3 className="font-serif font-bold text-lg text-[var(--text-color)] mb-1">Загрузка путеводителя</h3>
                  <p className="text-xs font-medium text-[var(--text-muted)] tracking-wide">Подготовка маршрута и заметок…</p>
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
                <MarkdownReader key={tripCode || 'default'} content={guideContent} />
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
      <AuthModal />
      <ToastContainer />
    </div>
  );
}

export default App;

import { useEffect, useState, useMemo, useCallback, useRef, type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { fabPop, cardItem, inputClearBtn, selectList } from '../../lib/motionPresets';
import { useLibraryStore, LibraryTrip } from '../../store/useLibraryStore';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import {
  Plus,
  Compass,
  ArrowLeft,
  ArrowRight,
  Search,
  X,
  Sparkles,
  Layers,
  Archive,
  CloudOff,
  Plane,
  Footprints,
  User,
  KeyRound,
  Copy,
  Check,
  type LucideIcon,
} from 'lucide-react';
import { UpdateGuideModal } from '../modals/UpdateGuideModal';
import { GuideEditorModal } from '../modals/GuideEditorModal';
import { TripSecurityModal } from '../modals/TripSecurityModal';
import { AddTripModal } from './AddTripModal';
import { TripPassportCard } from './TripPassportCard';
import { downloadMarkdownGuide } from '../../lib/downloadGuide';
import { showToast, copyToClipboard } from '../../lib/toast';
import { useScrollLock, resetScrollLockPosition } from '../../hooks/useScrollLock';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import {
  TripInfo,
  extractTripInfo,
  formatShortTripTitle,
  invalidateTripInfo,
  getTripPhase,
  getTripCountdown,
  getCachedTripInfo,
  cacheTripInfo,
  getCachedOfflineReady,
  setCachedOfflineReady,
} from '../../lib/tripInfo';
import { getCachedGuide } from '../../lib/guideCache';
import { auth } from '../../lib/firebase';
import { resolveUserPhotoUrl } from '../../lib/authSync';
import { TravelerAvatar } from '../common/TravelerAvatar';
import { prefetchTripAuthors } from '../../lib/authorsCache';

type FilterType = 'all' | 'active' | 'past';
type TripPhase = 'active' | 'upcoming' | 'undated' | 'past';

const SECTION_META: Record<TripPhase, { title: string; icon: LucideIcon }> = {
  active: { title: 'В пути', icon: Footprints },
  upcoming: { title: 'Предстоящие', icon: Plane },
  undated: { title: 'Без дат', icon: Compass },
  past: { title: 'Прошедшие', icon: Archive },
};
const SECTION_ORDER: TripPhase[] = ['active', 'upcoming', 'undated', 'past'];

/** Читает локальный прогресс чтения поездки (0..100, устройство). */
function readProgressPercent(tripCode: string): number {
  try {
    const val = localStorage.getItem(`reading_pos_${tripCode}`);
    if (!val) return 0;
    const parsed = parseInt(val, 10);
    return isNaN(parsed) ? 0 : Math.min(100, Math.max(0, parsed));
  } catch {
    return 0;
  }
}

export const LibraryScreen = () => {
  const {
    libraryCode,
    setTripCode,
    tripCode,
    userUid,
    userName,
    userEmail,
    userPhotoUrl,
    userAvatarPreset,
    isAnonymous,
  } = useAppStore();
  const effectivePhotoUrl = userPhotoUrl || resolveUserPhotoUrl(auth.currentUser);
  const {
    libraryTrips,
    isLibraryLoading,
    subscribeToLibrary,
    restartLibrarySubscription,
    removeTripFromLibrary,
    fetchGuideContent,
  } = useLibraryStore();
  const { setShowLibrary, showLibrary, setActivePanel, openAuthModal } = useUiStore();

  const [isAdding, setIsAdding] = useState(false);
  const [addTab, setAddTab] = useState<'create' | 'join'>('create');
  const [tripToDelete, setTripToDelete] = useState<LibraryTrip | null>(null);
  const [tripToUpdate, setTripToUpdate] = useState<string | null>(null);
  const [tripToEdit, setTripToEdit] = useState<string | null>(null);
  const [tripToSecure, setTripToSecure] = useState<LibraryTrip | null>(null);
  const lastSecuredTripRef = useRef<LibraryTrip | null>(null);
  const liveSecuredTrip = useMemo(() => {
    if (!tripToSecure) return null;
    return libraryTrips.find((t) => t.tripCode === tripToSecure.tripCode) || tripToSecure;
  }, [tripToSecure, libraryTrips]);
  if (liveSecuredTrip) {
    lastSecuredTripRef.current = liveSecuredTrip;
  }
  const activeSecuredTrip = liveSecuredTrip || lastSecuredTripRef.current;
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<FilterType>('all');
  const [copiedGuestCode, setCopiedGuestCode] = useState(false);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState<boolean>(() => {
    if (!libraryCode) return false;
    try {
      return sessionStorage.getItem(`nomadic_guest_banner_session_v2_${libraryCode}`) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!libraryCode) return;
    try {
      setGuestBannerDismissed(
        sessionStorage.getItem(`nomadic_guest_banner_session_v2_${libraryCode}`) === '1'
      );
    } catch {
      setGuestBannerDismissed(false);
    }
  }, [libraryCode]);

  // Метаданные гайдов (маршрут/даты) + признаки офлайн-доступности, по коду поездки.
  // Синхронная инициализация в useState(() => ...) гарантирует, что уже в 1-м кадре
  // анимации открытия карточки стоят в своих целевых фазовых секциях без перескока.
  const [tripInfos, setTripInfos] = useState<Record<string, TripInfo | null>>(() => {
    const initial: Record<string, TripInfo | null> = {};
    libraryTrips.forEach((t) => {
      initial[t.tripCode] = getCachedTripInfo(t.tripCode);
    });
    return initial;
  });
  const [offlineReady, setOfflineReady] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    libraryTrips.forEach((t) => {
      initial[t.tripCode] = getCachedOfflineReady(t.tripCode);
    });
    return initial;
  });
  const [infoEpoch, setInfoEpoch] = useState(0); // bump после «Обновить гайд»
  const infoPendingRef = useRef<Set<string>>(new Set());
  const infoParsedRef = useRef<Set<string>>(new Set()); // уже успешно прочитаны из IDB

  // Медленная сеть: скелетоны без ответа дольше 4 с получают объяснение и «Повторить»
  const [slowLoad, setSlowLoad] = useState(false);
  const [forceSkeleton, setForceSkeleton] = useState(false);
  const [isNarrowScreen, setIsNarrowScreen] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth < 640 || (window.innerWidth >= 768 && window.innerWidth < 880)
      : false
  );

  useScrollLock(!!tripToDelete || (showLibrary && !!tripCode));

  useEffect(() => {
    const handleResize = () => {
      setIsNarrowScreen(
        window.innerWidth < 640 || (window.innerWidth >= 768 && window.innerWidth < 880)
      );
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleClickOutside = () => setOpenMenuId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    if (libraryCode) {
      const unsub = subscribeToLibrary(libraryCode);
      return () => unsub();
    }
  }, [libraryCode, subscribeToLibrary]);

  // Медленный ответ сервера
  useEffect(() => {
    if (isLibraryLoading && libraryTrips.length === 0) {
      const t = setTimeout(() => setSlowLoad(true), 4000);
      return () => clearTimeout(t);
    }
    setSlowLoad(false);
  }, [isLibraryLoading, libraryTrips.length]);

  // Фиксируем код активной поездки на время жизни экрана Библиотеки,
  // чтобы при клике на другую карточку список не пересортировывался прямо во время анимации закрытия
  const sortAnchorTripCodeRef = useRef(tripCode);
  if (showLibrary) {
    sortAnchorTripCodeRef.current = tripCode;
  }

  const sortedTrips = useMemo(() => {
    const anchorCode = sortAnchorTripCodeRef.current;
    return [...libraryTrips].sort((a, b) => {
      // Активную (открытую) поездку поднимаем наверх списка
      if (a.tripCode === anchorCode) return -1;
      if (b.tripCode === anchorCode) return 1;
      return b.addedAt - a.addedAt;
    });
  }, [libraryTrips]);

  // Загрузка и парсинг гайдов для карточек: один проход, общий кэш в lib/tripInfo.
  // infoEpoch инкрементируется после закрытия «Обновить гайд» — кэш уже инвалидирован
  // внутри модалки, поэтому данные перечитаются и карточки покажут свежие даты/маршрут.
  useEffect(() => {
    // Синхронная фаза: проверяем, появились ли новые поездки в sortedTrips или обновился кэш
    setTripInfos((prev) => {
      let changed = false;
      const next = { ...prev };
      sortedTrips.forEach((t) => {
        const cached = getCachedTripInfo(t.tripCode);
        if (next[t.tripCode] !== cached) {
          next[t.tripCode] = cached;
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    // Асинхронная фаза: читаем IndexedDB (или подгружаем из облака при холодном кэше) для распарсивания и офлайн-флага
    sortedTrips.forEach((t) => {
      const code = t.tripCode;
      if (getCachedTripInfo(code) && infoParsedRef.current.has(code)) return;
      if (infoPendingRef.current.has(code)) return;
      infoPendingRef.current.add(code);

      getCachedGuide(code)
        .then(async (cachedMarkdown) => {
          const markdown = cachedMarkdown || (await fetchGuideContent(code));
          infoPendingRef.current.delete(code);
          infoParsedRef.current.add(code);
          let info = getCachedTripInfo(code);
          if (markdown && !info) {
            info = extractTripInfo(markdown);
            cacheTripInfo(code, info);
          }
          const isOffline = !!markdown;
          setCachedOfflineReady(code, isOffline);
          setTripInfos((prev) => (prev[code] === info ? prev : { ...prev, [code]: info }));
          setOfflineReady((prev) => (prev[code] === isOffline ? prev : { ...prev, [code]: isOffline }));
        })
        .catch(() => {
          infoPendingRef.current.delete(code);
        });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedTrips, infoEpoch]);

  // Фоновый ленивый прогрев участников поездок для мгновенного открытия модалки «Безопасность»
  useEffect(() => {
    if (sortedTrips.length === 0) return;
    const timer = setTimeout(() => {
      prefetchTripAuthors(sortedTrips.map((t) => t.tripCode));
    }, 400);
    return () => clearTimeout(timer);
  }, [sortedTrips]);

  // Локальный прогресс чтения по поездкам (для полосок на карточках)
  const readingProgress = useMemo(() => {
    const map: Record<string, number> = {};
    sortedTrips.forEach((t) => {
      map[t.tripCode] = readProgressPercent(t.tripCode);
    });
    return map;
  }, [sortedTrips, infoEpoch]);


  // Фаза поездки с учётом того, что гайд мог ещё не распарситься
  const phaseOf = useCallback(
    (t: LibraryTrip): TripPhase => {
      const phase = getTripPhase(tripInfos[t.tripCode] ?? null);
      if (phase === 'active') return 'active';
      if (phase === 'upcoming') return 'upcoming';
      if (phase === 'past') return 'past';
      return 'undated';
    },
    [tripInfos]
  );

  // Подсчёт по вкладкам (без учёта поиска — стабильные числа на табах)
  const counts = useMemo(() => {
    let active = 0;
    let past = 0;
    sortedTrips.forEach((t) => {
      if (phaseOf(t) === 'past') past++;
      else active++;
    });
    return { all: sortedTrips.length, active, past };
  }, [sortedTrips, phaseOf]);

  // Фильтрация списка поездок по поисковому запросу и табам
  const filteredTrips = useMemo(() => {
    let list = sortedTrips;

    if (filterTab === 'active') {
      list = list.filter((t) => phaseOf(t) !== 'past');
    } else if (filterTab === 'past') {
      list = list.filter((t) => phaseOf(t) === 'past');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((t) => {
        const title = (t.meta.title || '').toLowerCase();
        const subtitle = (t.meta.subtitle || '').toLowerCase();
        const code = t.tripCode.toLowerCase();
        const route = (tripInfos[t.tripCode]?.route || []).join(' ').toLowerCase();
        return title.includes(q) || subtitle.includes(q) || code.includes(q) || route.includes(q);
      });
    }

    return list;
  }, [sortedTrips, filterTab, searchQuery, tripInfos, phaseOf]);

  // Журнальные секции по фазам поездки
  const sections = useMemo(() => {
    const buckets: Record<TripPhase, LibraryTrip[]> = {
      active: [],
      upcoming: [],
      undated: [],
      past: [],
    };
    filteredTrips.forEach((t) => buckets[phaseOf(t)].push(t));

    buckets.upcoming.sort((a, b) => {
      const da = tripInfos[a.tripCode]?.dateFrom?.getTime() ?? Infinity;
      const db = tripInfos[b.tripCode]?.dateFrom?.getTime() ?? Infinity;
      return da - db; // ближайшая первой
    });
    buckets.past.sort((a, b) => {
      const da = tripInfos[a.tripCode]?.dateTo?.getTime() ?? 0;
      const dbb = tripInfos[b.tripCode]?.dateTo?.getTime() ?? 0;
      return dbb - da; // свежезавершённые выше
    });
    return buckets;
  }, [filteredTrips, tripInfos, phaseOf]);

  // Hero-строка: ближайшая предстоящая поездка
  const nextTrip = sections.upcoming[0] || null;
  const nextTripInfo = nextTrip ? tripInfos[nextTrip.tripCode] ?? null : null;
  const nextTripCountdown = nextTripInfo ? getTripCountdown(nextTripInfo) : null;
  const showHero = !!nextTrip && filterTab !== 'past' && !searchQuery.trim();

  // Авто-открытие единственной поездки: один раз за маунт,
  // чтобы удаление предпоследней поездки не выбрасывало пользователя в гайд
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (autoOpenedRef.current || isLibraryLoading) return;
    if (libraryTrips.length === 1 && !showLibrary && !tripCode && !isAdding) {
      autoOpenedRef.current = true;
      handleTripClick(libraryTrips[0].tripCode);
    }
  }, [libraryTrips, isLibraryLoading, showLibrary, tripCode, isAdding]);

  const handleTripClick = useCallback((code: string) => {
    if (code !== tripCode) {
      resetScrollLockPosition();
      setTripCode(code);
    }
    setShowLibrary(false);
  }, [tripCode, setTripCode, setShowLibrary]);

  const handleOpenNotes = useCallback((code: string) => {
    if (code !== tripCode) {
      resetScrollLockPosition();
      setTripCode(code);
    }
    setShowLibrary(false);
    setActivePanel('notes');
  }, [tripCode, setTripCode, setShowLibrary, setActivePanel]);

  const handleDownloadTrip = useCallback(async (trip: LibraryTrip) => {
    try {
      showToast('Подготовка файла...');
      const content = await fetchGuideContent(trip.tripCode);
      if (!content) {
        showToast('Не удалось загрузить содержимое гайда');
        return;
      }
      downloadMarkdownGuide(content, trip.meta.title, trip.tripCode);
    } catch (e) {
      console.error(e);
      showToast('Ошибка при скачивании файла');
    }
  }, [fetchGuideContent]);

  const handleShareTrip = useCallback(async (trip: LibraryTrip) => {
    const shareUrl = `${window.location.origin}/?join=${trip.tripCode}`;
    const tripTitle = trip.meta.title || 'Nomadic';
    const shareData = {
      title: `${tripTitle} — Nomadic`,
      text: `Присоединяйтесь к путеводителю «${tripTitle}» в Nomadic!\nКод поездки: ${trip.tripCode}\n\n`,
      url: shareUrl,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        copyToClipboard(shareUrl, 'Ссылка на поездку скопирована в буфер обмена');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        copyToClipboard(shareUrl, 'Ссылка на поездку скопирована в буфер обмена');
      }
    }
  }, []);

  const confirmDelete = () => {
    if (!tripToDelete || !libraryCode) return;
    const targetCode = tripToDelete.tripCode;
    setTripToDelete(null);
    invalidateTripInfo(targetCode);
    void removeTripFromLibrary(libraryCode, targetCode);
    showToast('Поездка убрана из вашей библиотеки');
  };

  const openAdd = useCallback((tab: 'create' | 'join') => {
    setAddTab(tab);
    setIsAdding(true);
  }, []);

  const handleRetryLoad = useCallback(() => {
    setSlowLoad(false);
    setForceSkeleton(true);
    setTimeout(() => setForceSkeleton(false), 4000);
    restartLibrarySubscription();
  }, [restartLibrarySubscription]);

  const filterOptions = useMemo(() => [
    {
      value: 'all' as FilterType,
      label: <>Все<span className="hidden sm:inline text-[var(--text-muted)] font-medium">&nbsp;{counts.all}</span></>,
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      value: 'active' as FilterType,
      label: <>Активные<span className="hidden sm:inline text-[var(--text-muted)] font-medium">&nbsp;{counts.active}</span></>,
      icon: <Sparkles className="w-3.5 h-3.5" />,
    },
    {
      value: 'past' as FilterType,
      label: <>Прошедшие<span className="hidden sm:inline text-[var(--text-muted)] font-medium">&nbsp;{counts.past}</span></>,
      icon: <Archive className="w-3.5 h-3.5" />,
    },
  ], [counts]);

  const renderCard = (trip: LibraryTrip) => {
    // Пока экран Библиотеки закрывается (!showLibrary), замораживаем статус «Сейчас открыта»
    // за исходной поездкой (sortAnchorTripCodeRef), чтобы кликнутая карточка не меняла бейдж и высоту на лету
    const activeCodeForCard = showLibrary ? tripCode : sortAnchorTripCodeRef.current;
    const isCurrent = trip.tripCode === activeCodeForCard;
    const isMenuOpen = openMenuId === trip.tripCode;

    return (
      <TripPassportCard
        key={trip.tripCode}
        trip={trip}
        info={tripInfos[trip.tripCode] ?? null}
        isCurrent={isCurrent}
        isOfflineReady={offlineReady[trip.tripCode]}
        readingPercent={readingProgress[trip.tripCode] ?? 0}
        onOpen={handleTripClick}
        onOpenNotes={handleOpenNotes}
        onShare={handleShareTrip}
        onDownload={handleDownloadTrip}
        onEditGuide={(code) => setTripToEdit(code)}
        onUpdateGuide={(code) => setTripToUpdate(code)}
        onOpenSecurity={(t) => setTripToSecure(t)}
        onDelete={(t) => setTripToDelete(t)}
        isMenuOpen={isMenuOpen}
        onToggleMenu={(e) => {
          e.stopPropagation();
          setOpenMenuId(isMenuOpen ? null : trip.tripCode);
        }}
        onCloseMenu={() => setOpenMenuId(null)}
      />
    );
  };

  const renderSkeletons = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6" aria-hidden>
      {[0, 1].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl md:rounded-3xl border border-[var(--border-color)] bg-[var(--surface-color)] p-5 md:p-6 flex flex-col relative"
          style={{ minHeight: 200 }}
        >
          <div className="flex items-start gap-3.5 mb-4 pr-8">
            <div className="w-10 h-10 md:w-11 md:h-11 rounded-xl bg-[var(--highlight-bg)] animate-pulse shrink-0" />
            <div className="flex-1 min-w-0 pt-0.5 space-y-2">
              <div className="h-4 w-20 rounded-full bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '120ms' }} />
              <div className="h-5 w-3/4 rounded-lg bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '200ms' }} />
            </div>
            <div className="h-8 w-8 rounded-xl bg-[var(--highlight-bg)] animate-pulse shrink-0" style={{ animationDelay: '280ms' }} />
          </div>
          <div className="space-y-2 mb-5 pl-0.5">
            <div className="h-4 w-1/2 rounded-lg bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '360ms' }} />
            <div className="h-4 w-2/5 rounded-lg bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '440ms' }} />
          </div>
          <div className="mt-auto flex items-center justify-between pt-3 border-t border-[var(--border-color)]/50">
            <div className="flex gap-2">
              <div className="h-9 w-9 rounded-xl bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '520ms' }} />
              <div className="h-9 w-24 rounded-xl bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '600ms' }} />
            </div>
            <div className="h-9 w-24 rounded-xl bg-[var(--highlight-bg)] animate-pulse" style={{ animationDelay: '680ms' }} />
          </div>
        </div>
      ))}
      {slowLoad && (
        <div className="col-span-full flex flex-col items-center text-center py-4">
          <CloudOff className="w-5 h-5 text-[var(--text-muted)] mb-2" />
          <p className="text-sm text-[var(--text-muted)] mb-3 max-w-xs">
            Сервер долго не отвечает. Возможно, нет соединения — локальные поездки появятся сразу после синхронизации.
          </p>
          <button
            type="button"
            onClick={handleRetryLoad}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] text-[var(--text-color)] transition-colors cursor-pointer border border-[var(--border-color)]"
          >
            Повторить
          </button>
        </div>
      )}
    </div>
  );

  const showSkeletons = (isLibraryLoading && libraryTrips.length === 0) || forceSkeleton;

  return (
    <div className="relative min-h-screen bg-[var(--bg-color)] p-4 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] sm:p-6 sm:pt-[calc(1.5rem+env(safe-area-inset-top,0px))] lg:p-10 lg:pt-[calc(2.5rem+env(safe-area-inset-top,0px))] pb-32 md:pb-24 font-sans max-w-5xl mx-auto">

      {/* Лаконичная шапка раздела */}
      <div className="flex items-center justify-between gap-3 mb-5 sm:mb-6">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          {tripCode && (
            <button
              type="button"
              onClick={() => setShowLibrary(false)}
              className="w-9 h-9 rounded-full border border-[var(--border-color)] bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] hover:border-[var(--border-hover)] text-[var(--text-color)] flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-2xs active:scale-95 box-border"
              title="Назад к путеводителю"
              aria-label="Назад к путеводителю"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          )}

          <h1 className="inline-flex items-center h-9 font-serif text-xl sm:text-2xl md:text-[30px] font-bold tracking-tight text-[var(--text-color)] m-0 truncate leading-none">
            <span className="leading-none -translate-y-[2.5px] sm:-translate-y-[3px] truncate">
              Библиотека
            </span>
          </h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openAuthModal}
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-semibold bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] hover:border-[var(--accent-color)] transition-all cursor-pointer select-none active:scale-95 shadow-2xs box-border"
            title={
              isAnonymous
                ? 'Войти в аккаунт для синхронизации между устройствами'
                : `Аккаунт: ${userName || userEmail || 'Синхронизирован'}`
            }
          >
            {!isAnonymous ? (
              <>
                <TravelerAvatar
                  photoUrl={effectivePhotoUrl}
                  preset={userAvatarPreset}
                  seed={userUid || auth.currentUser?.uid || userEmail || userName}
                  alt={userName || 'Профиль'}
                  className="w-5 h-5"
                  roundedClassName="rounded-md"
                />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {userName || userEmail?.split('@')[0] || 'Профиль'}
                </span>
              </>
            ) : (
              <>
                <User className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                <span>Войти</span>
              </>
            )}
          </button>

          {libraryCode && (
            <button
              type="button"
              onClick={() => {
                copyToClipboard(libraryCode, `Код библиотеки скопирован: ${libraryCode}`);
                if (isAnonymous && guestBannerDismissed) {
                  setGuestBannerDismissed(false);
                  try {
                    sessionStorage.removeItem(`nomadic_guest_banner_session_v2_${libraryCode}`);
                  } catch {
                    // ignore
                  }
                }
              }}
              className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-mono font-semibold bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-color)] hover:border-[var(--accent-color)] transition-all cursor-pointer select-none active:scale-95 shadow-2xs box-border"
              title="Нажмите, чтобы скопировать ваш код библиотеки"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
              <span>{libraryCode}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openAdd('create')}
            className="hidden md:inline-flex items-center justify-center gap-2 h-9 bg-[var(--accent-color)] hover:opacity-90 active:scale-95 text-white font-semibold text-xs px-3.5 rounded-xl shadow-xs transition-all cursor-pointer shrink-0 box-border"
            title="Добавить поездку"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Новая поездка</span>
          </button>
        </div>
      </div>

      {/* Информационный блок для гостей: важность сохранения кода библиотеки или входа в аккаунт */}
      <AnimatePresence initial={false}>
        {isAnonymous && libraryCode && !guestBannerDismissed && (
          <motion.div
            key={`guest-banner-${libraryCode}`}
            {...cardItem}
            className="relative bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl p-3.5 sm:p-4 mb-5 shadow-2xs flex flex-col gap-2.5"
          >
            {/* Верхняя строка: Иконка + Заголовок + Кнопка закрытия */}
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="text-xs sm:text-sm font-bold text-[var(--text-color)] leading-snug truncate">
                  Сохраните код или привяжите аккаунт
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setGuestBannerDismissed(true);
                  try {
                    sessionStorage.setItem(`nomadic_guest_banner_session_v2_${libraryCode}`, '1');
                  } catch {
                    // ignore storage error
                  }
                }}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer bg-transparent border-none shrink-0 -mr-1"
                title="Скрыть подсказку"
                aria-label="Скрыть подсказку"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Контент на всю ширину на мобильных + кнопки в один ряд (слева и справа на ПК) */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-4">
              <p className="text-xs text-[var(--text-muted)] m-0 leading-relaxed md:max-w-[560px]">
                Код{' '}
                <span className="font-mono font-bold tracking-wider text-[var(--text-color)]">
                  {libraryCode}
                </span>{' '}
                синхронизирует поездки, заметки и права создателя между устройствами. Сохраните его или
                войдите в аккаунт, чтобы не потерять доступ.
              </p>

              <div className="grid sm:grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    copyToClipboard(libraryCode, `Код библиотеки скопирован: ${libraryCode}`);
                    setCopiedGuestCode(true);
                    setTimeout(() => setCopiedGuestCode(false), 2000);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[var(--highlight-bg)] hover:bg-[var(--border-color)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-color)] transition-colors cursor-pointer active:scale-95 box-border whitespace-nowrap"
                >
                  {copiedGuestCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
                  )}
                  <span className="truncate">
                    {copiedGuestCode ? 'Скопировано' : `Код ${libraryCode}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--accent-color)] hover:opacity-90 text-white text-xs font-semibold transition-all cursor-pointer active:scale-95 border-none shadow-2xs box-border whitespace-nowrap"
                >
                  <User className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Привязать аккаунт</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Объединённый логический блок: поиск и фильтры в одной плашке */}
      {libraryTrips.length > 0 && (
        <div className="bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl p-2 md:p-2.5 mb-6 shadow-2xs flex flex-col md:flex-row md:items-center gap-2 md:gap-3">
          {/* Этаж 1 (мобильные) / Левая часть (десктоп): Поле поиска */}
          <div className="relative flex-1 overflow-hidden rounded-xl">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[var(--text-muted)]">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isNarrowScreen
                  ? 'Название, город или код...'
                  : 'Поиск по названию, городу или коду...'
              }
              className="w-full h-[42px] pl-9 pr-8 rounded-xl text-xs sm:text-sm bg-[var(--highlight-bg)]/40 hover:bg-[var(--highlight-bg)]/60 focus:bg-[var(--surface-color)] border border-transparent focus:border-[var(--accent-color)]/40 text-[var(--text-color)] placeholder-[var(--text-muted)] focus:outline-none transition-all box-border"
            />
            <AnimatePresence initial={false}>
              {searchQuery && (
                <motion.button
                  key="clear-library-search"
                  {...inputClearBtn}
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[var(--text-muted)] hover:text-[var(--text-color)] cursor-pointer bg-transparent border-none"
                  title="Очистить поиск"
                  aria-label="Очистить поиск"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* Этаж 2 (мобильные) / Правая часть (десктоп): Пилюли Все / Активные / Прошедшие */}
          <div className="w-full md:w-auto shrink-0">
            <SegmentedTabs
              options={filterOptions}
              value={filterTab}
              onChange={(val) => setFilterTab(val)}
              size="sm"
              fullWidth={true}
              className="h-[42px] box-border"
            />
          </div>
        </div>
      )}

      {/* Направленная тост-строка результатов поиска и быстрого сброса фильтра (выезжает сверху вниз из-под строки поиска) */}
      <AnimatePresence initial={false}>
        {libraryTrips.length > 0 && searchQuery.trim().length > 0 && filteredTrips.length > 0 && (
          <motion.div
            key="library-search-status-bar"
            {...selectList}
            className="flex items-center justify-between gap-2 px-1 -mt-3 mb-4 text-xs text-[var(--text-muted)]"
          >
            <span>
              Найдено поездок: <strong className="font-semibold text-[var(--text-color)] tabular-nums">{filteredTrips.length}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                if (filterTab !== 'all') setFilterTab('all');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-color)] hover:underline cursor-pointer bg-transparent border-none p-0"
            >
              <span>Сбросить поиск</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Состояние загрузки: анатомические скелетоны + подсказка при медленной сети */}
      {showSkeletons ? (
        renderSkeletons()
      ) : libraryTrips.length === 0 ? (
        /* Пустая библиотека: онбординг с двумя сценариями */
        <motion.div
          {...cardItem}
          className="isolate transform-gpu flex flex-col items-center justify-center py-16 md:py-20 text-center px-4"
        >
          <div className="relative w-20 h-20 mb-5">
            <div
              aria-hidden
              className="absolute inset-0 rounded-[28px] opacity-25 blur-lg"
              style={{ background: 'var(--accent-color)' }}
            />
            <div className="relative w-20 h-20 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-[28px] flex items-center justify-center text-[var(--accent-color)]">
              <Compass className="w-9 h-9" />
            </div>
          </div>
          <h3 className="font-serif text-2xl md:text-[26px] font-semibold tracking-tight text-[var(--text-color)] mb-2">
            Здесь пока нет поездок
          </h3>
          <p className="text-[var(--text-muted)] max-w-sm text-sm mb-6 leading-relaxed">
            Создайте первое путешествие, загрузив путеводитель в формате Markdown, или подключитесь к поездке попутчика по коду.
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <button
              type="button"
              onClick={() => openAdd('create')}
              className="inline-flex items-center gap-2 bg-[var(--accent-color)] text-white rounded-xl px-5 py-3 font-semibold text-sm hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Создать первую поездку</span>
            </button>
            <button
              type="button"
              onClick={() => openAdd('join')}
              className="inline-flex items-center gap-2 bg-[var(--surface-color)] text-[var(--text-color)] rounded-xl px-5 py-3 font-semibold text-sm hover:bg-[var(--highlight-bg)] active:scale-95 transition-all cursor-pointer border border-[var(--border-color)]"
            >
              <Sparkles className="w-4 h-4" />
              <span>Подключиться по коду</span>
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="relative">
          <AnimatePresence mode="popLayout">
            {filteredTrips.length === 0 ? (
              /* Ничего не найдено по фильтру/поиску */
              <motion.div
                key={`empty-${filterTab}`}
                layout="position"
                {...cardItem}
                className="isolate transform-gpu flex flex-col items-center justify-center py-14 text-center px-6 bg-[var(--surface-color)]/50 border border-[var(--border-color)] rounded-3xl select-none"
              >
                <Search
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className="w-11 h-11 mb-3.5 text-[var(--text-muted)] opacity-25 shrink-0"
                />
                <p className="text-sm font-semibold tracking-tight text-[var(--text-color)] leading-snug m-0">
                  Ничего не найдено
                </p>
                <p className="text-xs font-normal text-[var(--text-muted)]/85 mt-1.5 max-w-[260px] leading-relaxed m-0">
                  {searchQuery
                    ? `По запросу «${searchQuery}» нет совпадений в выбранной вкладке`
                    : 'В данной вкладке пока нет подходящих путеводителей'}
                </p>
                {(searchQuery || filterTab !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setFilterTab('all');
                    }}
                    className="mt-3.5 text-xs font-semibold text-[var(--accent-color)] hover:underline cursor-pointer bg-transparent border-none"
                  >
                    Сбросить фильтры
                  </button>
                )}
              </motion.div>
            ) : (
              <motion.div
                key={`sections-${filterTab}`}
                layout="position"
                {...cardItem}
                className="isolate transform-gpu"
              >
                {/* Hero-строка: ближайшая предстоящая поездка */}
                <AnimatePresence mode="popLayout">
                  {showHero && nextTrip && nextTripCountdown && (
                    <motion.button
                      key={`hero-${nextTrip.tripCode}`}
                      layout="position"
                      {...cardItem}
                      type="button"
                      onClick={() => handleTripClick(nextTrip.tripCode)}
                      className="lib-accent isolate transform-gpu relative w-full flex items-center gap-4 text-left rounded-2xl border border-[var(--border-color)] hover:border-[var(--border-hover)] bg-[var(--surface-color)] p-4 md:p-5 mb-7 cursor-pointer transition-[border-color,box-shadow,background-color] duration-200 hover:shadow-md group outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]/50"
                      style={{
                        ...(nextTrip.meta.accentColor ? { '--trip-accent': nextTrip.meta.accentColor } : {}),
                        ...(nextTrip.meta.accentColorDark ? { '--trip-accent-dark': nextTrip.meta.accentColorDark } : {}),
                      } as CSSProperties}
                    >
                      <span
                        aria-hidden
                        className="w-10 h-10 md:w-11 md:h-11 rounded-xl border flex items-center justify-center shrink-0 self-start transition-colors"
                        style={{
                          background: 'color-mix(in srgb, var(--ta) 12%, transparent)',
                          borderColor: 'color-mix(in srgb, var(--ta) 26%, transparent)',
                          color: 'var(--tad)',
                        }}
                      >
                        <Plane className="w-5 h-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)] font-bold mb-0.5">
                          Ближайшая поездка
                        </span>
                        <span className="block font-serif text-base md:text-lg font-semibold text-[var(--text-color)] truncate">
                          {formatShortTripTitle(nextTrip.meta.title || nextTripInfo?.title, 'Поездка')}
                        </span>
                        {/* На узких экранах отсчёт переносим под название */}
                        {nextTripCountdown?.label && (
                          <span className="sm:hidden block text-xs font-bold tabular-nums mt-0.5" style={{ color: 'var(--tad)' }}>
                            {nextTripCountdown.label}
                          </span>
                        )}
                      </span>
                      {nextTripCountdown?.label && (
                        <span className="hidden sm:inline shrink-0 text-xs md:text-sm font-bold tabular-nums" style={{ color: 'var(--tad)' }}>
                          {nextTripCountdown.label}
                        </span>
                      )}
                      <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </motion.button>
                  )}
                </AnimatePresence>

                {/* Журнальные секции по фазам */}
                <AnimatePresence mode="popLayout">
                  {SECTION_ORDER.map((phaseKey) => {
                    const trips = sections[phaseKey];
                    if (trips.length === 0) return null;
                    const SectionIcon = SECTION_META[phaseKey].icon;
                    const hasOpenMenuInSection = trips.some((t) => t.tripCode === openMenuId);
                    return (
                      <motion.section
                        key={phaseKey}
                        layout="position"
                        {...cardItem}
                        className={`relative isolate transform-gpu mb-8 last:mb-0 ${
                          hasOpenMenuInSection ? 'z-30' : 'z-0'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 mb-3.5">
                          <SectionIcon className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={2.2} />
                          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--text-muted)] m-0">
                            {SECTION_META[phaseKey].title}
                          </h2>
                          <span className="nomadic-count-badge bg-[var(--highlight-bg)] text-[var(--accent-color)] border border-[color-mix(in_srgb,var(--accent-color)_20%,transparent)]"><span>{trips.length}</span></span>
                          <span aria-hidden className="flex-1 h-px bg-[var(--border-color)]" />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6 relative">
                          <AnimatePresence mode="popLayout">
                            {trips.map(renderCard)}
                          </AnimatePresence>
                        </div>
                      </motion.section>
                    );
                  })}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Мобильная плавающая кнопка добавления в thumb-zone */}
      <div className="fixed bottom-[calc(24px+env(safe-area-inset-bottom,0px))] right-5 z-30 md:hidden pointer-events-none">
        <motion.button
          type="button"
          {...fabPop}
          onClick={() => openAdd('create')}
          className="pointer-events-auto transform-gpu will-change-[transform,opacity] w-14 h-14 rounded-full bg-[var(--accent-color)] text-white flex items-center justify-center cursor-pointer active:scale-90 transition-transform focus:outline-none"
          style={{ boxShadow: '0 12px 28px -8px color-mix(in srgb, var(--accent-color) 55%, transparent)' }}
          title="Добавить поездку"
          aria-label="Добавить поездку"
        >
          <Plus className="w-7 h-7 stroke-[2.5]" />
        </motion.button>
      </div>

      {/* Диалог подтверждения удаления поездки из библиотеки */}
      <ConfirmDialog
        isOpen={!!tripToDelete}
        title="Убрать из библиотеки?"
        description={
          tripToDelete ? (
            <>
              Убрать «<strong>{formatShortTripTitle(tripToDelete.meta.title, tripToDelete.tripCode)}</strong>» из личного списка? Данные путеводителя и заметки сохраняются на сервере, их всегда можно вернуть по коду <strong>{tripToDelete.tripCode}</strong>.
            </>
          ) : null
        }
        confirmText="Убрать"
        cancelText="Отмена"
        variant="danger"
        onClose={() => setTripToDelete(null)}
        onConfirm={confirmDelete}
      />

      <AddTripModal
        isOpen={isAdding}
        initialTab={addTab}
        onClose={() => setIsAdding(false)}
      />

      <UpdateGuideModal
        isOpen={!!tripToUpdate}
        tripCode={tripToUpdate || ''}
        onOpenEditor={(code) => {
          setTripToUpdate(null);
          setTripToEdit(code);
        }}
        onClose={() => {
          setTripToUpdate(null);
          setInfoEpoch((e) => e + 1); // кэш уже инвалидирован в модалке — перечитываем карточки
        }}
      />

      <GuideEditorModal
        isOpen={!!tripToEdit}
        tripCode={tripToEdit || ''}
        onClose={() => setTripToEdit(null)}
        onSaved={(newMarkdown) => {
          if (tripToEdit) {
            const info = extractTripInfo(newMarkdown);
            cacheTripInfo(tripToEdit, info);
            setCachedOfflineReady(tripToEdit, true);
            setTripInfos((prev) => ({ ...prev, [tripToEdit]: info }));
            setOfflineReady((prev) => ({ ...prev, [tripToEdit]: true }));
          }
          setInfoEpoch((e) => e + 1);
        }}
      />

      <TripSecurityModal
        isOpen={!!tripToSecure}
        tripCode={activeSecuredTrip?.tripCode || ''}
        tripMeta={activeSecuredTrip?.meta || {}}
        onClose={() => setTripToSecure(null)}
        onCodeRotated={(newCode, newMeta, migratedInfo) => {
          const oldCode = activeSecuredTrip?.tripCode || '';
          if (oldCode) {
            infoParsedRef.current.delete(oldCode);
          }
          infoParsedRef.current.add(newCode);
          setTripToSecure((prev) =>
            prev ? { ...prev, tripCode: newCode, meta: newMeta } : null
          );
          setTripInfos((prev) => {
            const resolvedInfo = migratedInfo ?? (oldCode ? prev[oldCode] : null) ?? getCachedTripInfo(newCode);
            const next = Object.fromEntries(
              Object.entries(prev).filter(([k]) => k !== oldCode)
            );
            next[newCode] = resolvedInfo;
            return next;
          });
          setOfflineReady((prev) => {
            const wasOffline = (oldCode ? prev[oldCode] : undefined) ?? getCachedOfflineReady(newCode);
            const next = Object.fromEntries(
              Object.entries(prev).filter(([k]) => k !== oldCode)
            );
            next[newCode] = wasOffline;
            return next;
          });
          setInfoEpoch((e) => e + 1);
        }}
      />
    </div>
  );
};
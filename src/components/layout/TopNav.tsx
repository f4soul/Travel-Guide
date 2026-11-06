import {
  Moon,
  Sun,
  Copy,
  ChevronDown,
  ChevronRight,
  Library,
  Share2,
  FileEdit,
  User,
  CloudSun,
  Compass,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { popoverTop } from '../../lib/motionPresets';
import { CompassLoader } from '../common/CompassLoader';
import { TravelerAvatar } from '../common/TravelerAvatar';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useEffect, useState, useRef } from 'react';
import { ReadingProgress } from './ReadingProgress';
import { UpdateGuideModal } from '../modals/UpdateGuideModal';
import { LoadingShowcaseModal } from '../ui/LoadingShowcaseModal';
import { copyToClipboard } from '../../lib/toast';
import { useWeather } from '../../hooks/useWeather';
import { getWeatherIcon } from '../modals/WeatherPanel';
import { useNetStatus } from '../../lib/netStatus';
import { formatShortTripTitle, getCachedTripInfo } from '../../lib/tripInfo';
import { auth } from '../../lib/firebase';
import { resolveUserPhotoUrl } from '../../lib/authSync';
import { sanitizeDisplayName } from '../../lib/nameGuard';

const FONT_SIZE_OPTIONS = [
  { size: '15px', shortLabel: 'Мал.', label: 'Мелкий' },
  { size: '17px', shortLabel: 'Станд.', label: 'Обычный' },
  { size: '19px', shortLabel: 'Крупн.', label: 'Крупный' },
  { size: '22px', shortLabel: 'Макс.', label: 'Очень крупный' },
];

export const TopNav = () => {
  const {
    tripCode,
    libraryCode,
    theme,
    setTheme,
    userUid,
    userName,
    userEmail,
    userPhotoUrl,
    userAvatarPreset,
    isAnonymous,
  } = useAppStore();

  const effectivePhotoUrl = userPhotoUrl || resolveUserPhotoUrl(auth.currentUser);
  const avatarSeed = userUid || auth.currentUser?.uid || userEmail || userName || 'nomad';
  const cleanUserName = userName
    ? sanitizeDisplayName(userName, 'Путешественник')
    : userEmail?.split('@')[0] || 'Профиль';

  const setShowLibrary = useUiStore((s) => s.setShowLibrary);
  const activePanel = useUiStore((s) => s.activePanel);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const openAuthModal = useUiStore((s) => s.openAuthModal);
  const { libraryTrips } = useLibraryStore();

  const activeTrip = libraryTrips.find((t) => t.tripCode === tripCode);
  const isTripAdmin = Boolean(tripCode);
  const { weather, error: weatherError } = useWeather();
  const netStatus = useNetStatus();

  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showLoadingShowcase, setShowLoadingShowcase] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [fontSize, setFontSize] = useState(() => {
    return (
      localStorage.getItem('reading_font_size') ||
      localStorage.getItem('guide_font_size') ||
      '17px'
    );
  });

  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.style.setProperty('--reading-font-size', fontSize);
    document.documentElement.style.setProperty('--font-size-base', fontSize);
    localStorage.setItem('reading_font_size', fontSize);
    localStorage.setItem('guide_font_size', fontSize);
  }, [fontSize]);

  // Отслеживаем прокрутку ниже карточки TripHero (~240px), чтобы не дублировать название страны вверху страницы,
  // но плавно показывать его в шапке при чтении длинного текста путеводителя.
  useEffect(() => {
    const handleScroll = () => {
      const passed = window.scrollY > 240;
      setScrolledPastHero((prev) => (prev !== passed ? passed : prev));
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Закрытие единого меню по клику вне или по клавише Escape
  useEffect(() => {
    if (!showProfileMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowProfileMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showProfileMenu]);

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  const handleShareTrip = async () => {
    if (!tripCode) return;
    const shareUrl = `${window.location.origin}/?join=${tripCode}`;
    const shareTitle = activeTrip?.meta?.title || 'Путеводитель Nomadic';
    const shareText = `Присоединяйся к нашей поездке «${shareTitle}» в Nomadic! Код: ${tripCode}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
      }
    }

    copyToClipboard(
      shareUrl,
      'Ссылка-приглашение скопирована! Отправьте её попутчикам.'
    );
  };

  const shortTripName = formatShortTripTitle(
    activeTrip?.meta?.title || (tripCode ? getCachedTripInfo(tripCode)?.title : undefined)
  );

  return (
    <>
      <header className="fixed top-0 left-0 right-0 h-[var(--header-height)] bg-[var(--bg-color)] border-b border-[var(--border-color)] flex items-center justify-between gap-3 px-4 md:px-6 z-[100]">
        {/* ================= ЛЕВАЯ ЧАСТЬ: ИНТЕРАКТИВНЫЙ КОМПАС + БРЕНД NOMADIC + КОНТЕКСТ ПРИ СКРОЛЛЕ ================= */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <CompassLoader size={36} isStatic spinOnClick />

          <div className="flex items-center gap-2 min-w-0 flex-1 h-9">
            <button
              type="button"
              onClick={() => {
                if (libraryCode) setShowLibrary(true);
              }}
              className="inline-flex items-center h-9 font-serif text-xl md:text-2xl font-bold tracking-tight text-[var(--text-color)] hover:text-[var(--accent-color)] transition-colors cursor-pointer bg-transparent border-none p-0 shrink-0 leading-none"
              title={libraryCode ? 'Перейти в библиотеку поездок' : 'Nomadic'}
            >
              <span className="leading-none -translate-y-[2.5px]">Nomadic</span>
            </button>

            {/* Контекстное название поездки плавно появляется только когда карточка TripHero прокручена вверх */}
            <AnimatePresence initial={false}>
              {scrolledPastHero && shortTripName && (
                <motion.div
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="hidden sm:flex items-center gap-2 min-w-0 h-9"
                >
                  <span className="text-[var(--border-color)] font-light select-none leading-none shrink-0">/</span>
                  <button
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    className="inline-flex items-center h-9 min-w-0 max-w-[180px] sm:max-w-[260px] md:max-w-[380px] lg:max-w-[520px] xl:max-w-[640px] font-serif text-sm md:text-base font-bold text-[var(--text-muted)] hover:text-[var(--text-color)] transition-colors cursor-pointer bg-transparent border-none p-0"
                    title="Наверх к паспорту маршрута"
                  >
                    <span className="block leading-[1.35] py-0.5 -translate-y-[1px] truncate">{shortTripName}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* ================= ПРАВАЯ ЧАСТЬ: ПОГОДА + БИБЛИОТЕКА + КАРТОЧКА ПРОФИЛЯ С МЕНЮ ================= */}
        <div className="flex items-center gap-2 shrink-0">
          {/* 1. Кнопка Погоды (всегда под рукой в 1 клик в шапке) */}
          {tripCode && (
            <button
              type="button"
              onClick={() => setActivePanel(activePanel === 'weather' ? null : 'weather')}
              className={`h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none active:scale-95 box-border leading-none ${
                activePanel === 'weather'
                  ? 'bg-[var(--highlight-bg)] border-[var(--accent-color)]/50 text-[var(--accent-color)]'
                  : 'bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] border-[var(--border-color)] text-[var(--text-color)]'
              }`}
              title="Погода по городам маршрута"
              aria-label="Погода по маршруту"
            >
              {weather ? (
                <>
                  <span className="flex items-center justify-center shrink-0">
                    {getWeatherIcon(weather.current_weather.weathercode, 'w-4 h-4')}
                  </span>
                  <span className="tabular-nums font-bold">
                    {Math.round(weather.current_weather.temperature)}°
                  </span>
                </>
              ) : weatherError ? (
                <CloudSun className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              ) : (
                <CompassLoader size={16} />
              )}
            </button>
          )}

          {/* 2. Кнопка «Библиотека» на десктопе (1 клик) */}
          {libraryCode && (
            <button
              type="button"
              onClick={() => setShowLibrary(true)}
              className="hidden md:inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] border border-[var(--border-color)] text-xs font-semibold text-[var(--text-color)] transition-colors cursor-pointer select-none active:scale-95 box-border leading-none"
              title="Все мои поездки (Библиотека)"
            >
              <Library className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
              <span>Библиотека</span>
            </button>
          )}

          {/* 3. Единая карточка Профиля и Меню управления (Desktop + Mobile) */}
          <div ref={profileMenuRef} className="relative flex items-center">
            <button
              type="button"
              onClick={() => setShowProfileMenu((prev) => !prev)}
              aria-expanded={showProfileMenu}
              aria-haspopup="menu"
              className={`h-9 pl-1.5 pr-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer select-none active:scale-95 box-border leading-none ${
                showProfileMenu
                  ? 'bg-[var(--highlight-bg)] border-[var(--accent-color)]/50 text-[var(--text-color)]'
                  : 'bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] border-[var(--border-color)] text-[var(--text-color)]'
              }`}
              title="Профиль, настройки чтения и управление поездкой"
            >
              {!isAnonymous ? (
                <>
                  <TravelerAvatar
                    photoUrl={effectivePhotoUrl}
                    preset={userAvatarPreset}
                    seed={avatarSeed}
                    alt={cleanUserName}
                    className="w-6 h-6"
                    roundedClassName="rounded-lg"
                  />
                  <span className="hidden sm:inline max-w-[108px] truncate">
                    {cleanUserName}
                  </span>
                </>
              ) : (
                <>
                  <div className="w-6 h-6 rounded-lg bg-[var(--highlight-bg)] flex items-center justify-center text-[var(--accent-color)] shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <span className="hidden sm:inline">Меню</span>
                </>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-200 shrink-0 ${
                  showProfileMenu ? 'rotate-180 text-[var(--text-color)]' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {showProfileMenu && (
                <motion.div
                  {...popoverTop}
                  className="absolute right-0 top-[calc(100%+0.5rem)] z-[220] w-72 p-2 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-xl flex flex-col gap-1 isolate transform-gpu will-change-[transform,opacity] subpixel-antialiased [backface-visibility:hidden]"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* БЛОК 1: Карточка профиля путешественника (открывает AuthModal) */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      openAuthModal();
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-[var(--highlight-bg)]/50 hover:bg-[var(--highlight-bg)] border border-[var(--border-color)]/70 flex items-center justify-between gap-2.5 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {!isAnonymous ? (
                        <TravelerAvatar
                          photoUrl={effectivePhotoUrl}
                          preset={userAvatarPreset}
                          seed={avatarSeed}
                          alt={cleanUserName}
                          className="w-9 h-9"
                          roundedClassName="rounded-xl"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-[var(--surface-color)] border border-[var(--border-color)] flex items-center justify-center text-[var(--accent-color)] shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-[13px] font-bold text-[var(--text-color)] truncate">
                            {isAnonymous ? 'Войти в аккаунт' : cleanUserName}
                          </span>
                          {!isAnonymous && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                              title="Синхронизация включена"
                            />
                          )}
                        </div>
                        {!isAnonymous && (
                          <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {userEmail || 'Профиль и выбор аватара'}
                          </div>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-color)] group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>

                  {/* БЛОК 2: Действия с поездкой и библиотекой */}
                  <div className="pt-1 flex flex-col gap-0.5">
                    {libraryCode && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          setShowLibrary(true);
                        }}
                        className="md:hidden w-full text-left px-3 h-9 text-xs sm:text-[13px] rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                      >
                        <Library className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                        <span>Библиотека</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        handleShareTrip();
                      }}
                      className="w-full text-left px-3 h-9 text-xs sm:text-[13px] rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                    >
                      <Share2 className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                      <span className="truncate">Поделиться поездкой</span>
                    </button>

                    {isTripAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          setShowUpdateModal(true);
                        }}
                        className="w-full text-left px-3 h-9 text-xs sm:text-[13px] rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                      >
                        <FileEdit className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                        <span>Обновить путеводитель</span>
                      </button>
                    )}

                    {tripCode && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          copyToClipboard(tripCode, `Код поездки скопирован: ${tripCode}`);
                        }}
                        className="w-full text-left px-3 h-9 text-xs sm:text-[13px] rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                        title={netStatus.label}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Copy className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          <span className="truncate">Скопировать код</span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold tracking-wider px-2 py-0.5 rounded-lg bg-[var(--highlight-bg)] text-[var(--accent-color)] border border-[var(--border-color)] shrink-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              netStatus.status === 'online'
                                ? 'bg-emerald-500'
                                : netStatus.status === 'reconnecting'
                                  ? 'bg-amber-400 animate-pulse'
                                  : 'bg-stone-400'
                            }`}
                          />
                          <span>{tripCode}</span>
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="my-1 h-px bg-[var(--border-color)]/60" />

                  {/* БЛОК 3: Вид и чтение (размер шрифта и тема прямо внутри меню в 1 клик) */}
                  <div className="px-2 py-1 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Размер текста
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        {FONT_SIZE_OPTIONS.find((o) => o.size === fontSize)?.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-color)] border border-[var(--border-color)]">
                      {FONT_SIZE_OPTIONS.map((opt) => {
                        const active = fontSize === opt.size;
                        return (
                          <button
                            key={opt.size}
                            type="button"
                            onClick={() => setFontSize(opt.size)}
                            className={`h-7 rounded-lg text-[11px] font-semibold flex items-center justify-center transition-colors cursor-pointer border-none ${
                              active
                                ? 'bg-[var(--accent-color)] text-white shadow-2xs'
                                : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)]'
                            }`}
                            title={opt.label}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="w-full text-left px-3 h-9 text-xs sm:text-[13px] rounded-xl flex items-center justify-between hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                  >
                    <div className="flex items-center gap-2.5">
                      {theme === 'dark' ? (
                        <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <Moon className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      )}
                      <span>Тема оформления</span>
                    </div>
                    <span className="text-xs font-semibold text-[var(--text-muted)]">
                      {theme === 'dark' ? 'Тёмная' : 'Светлая'}
                    </span>
                  </button>

                  <div className="my-1 h-px bg-[var(--border-color)]/60" />

                  {/* Тестовый стенд экранов загрузки и состояний компаса Nomadic */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowLoadingShowcase(true);
                    }}
                    className="w-full text-left px-3 h-9 text-xs sm:text-[13px] rounded-xl flex items-center justify-between hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none bg-transparent font-medium"
                  >
                    <div className="flex items-center gap-2.5">
                      <Compass className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                      <span>Стенд экранов загрузки</span>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[var(--accent-color)]/12 text-[var(--accent-color)]">
                      Тест
                    </span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <ReadingProgress />
      </header>

      <AnimatePresence>
        {showUpdateModal && tripCode && (
          <UpdateGuideModal tripCode={tripCode} onClose={() => setShowUpdateModal(false)} />
        )}
      </AnimatePresence>

      <LoadingShowcaseModal
        isOpen={showLoadingShowcase}
        onClose={() => setShowLoadingShowcase(false)}
      />
    </>
  );
};

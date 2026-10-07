import { Moon, Sun, LogOut, Copy, ChevronDown, ChevronRight, Library, Share2, FileEdit } from 'lucide-react';
import { CompassLoader } from '../common/CompassLoader';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useEffect, useState, useRef } from 'react';
import { ReadingProgress } from './ReadingProgress';
import { UpdateGuideModal } from '../modals/UpdateGuideModal';
import { copyToClipboard } from '../../lib/toast';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useWeather } from '../../hooks/useWeather';
import { getWeatherIcon } from '../modals/WeatherPanel';
import { useNetStatus } from '../../lib/netStatus';

const FONT_SIZE_OPTIONS = [
  { size: '15px', label: 'Мелкий' },
  { size: '17px', label: 'Обычный' },
  { size: '19px', label: 'Крупный' },
  { size: '22px', label: 'Очень крупный' },
];

export const TopNav = () => {
  const { tripCode, libraryCode, theme, setTheme, logout, userUid } = useAppStore();
  const setShowLibrary = useUiStore((s) => s.setShowLibrary);
  const setActivePanel = useUiStore((s) => s.setActivePanel);
  const { libraryTrips } = useLibraryStore();
  
  const activeTrip = libraryTrips.find(t => t.tripCode === tripCode);
  const isTripAdmin = activeTrip?.meta?.authorId === userUid;
  const { weather, error: weatherError } = useWeather();
  const netStatus = useNetStatus();
  const [showFontSizeMenu, setShowFontSizeMenu] = useState(false);

  const getNetDotColor = () => {
    if (netStatus.status === 'online') return 'bg-emerald-500';
    if (netStatus.status === 'reconnecting') return 'bg-amber-500 animate-pulse';
    return 'bg-zinc-400 dark:bg-zinc-500';
  };
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [fontSize, setFontSizeState] = useState('17px');
  const isDesktop = useIsDesktop();
  
  const desktopFontMenuRef = useRef<HTMLDivElement>(null);
  const mobileFontMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const badgeTriggerRef = useRef<HTMLDivElement>(null);

  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light');

  const setFontSize = (size: string) => {
    setFontSizeState(size);
    document.documentElement.style.setProperty('--reading-font-size', size);
    localStorage.setItem('guide_fontsize', size);
    setShowFontSizeMenu(false);
    setShowMobileMenu(false);
  };

  const handleShareTrip = async () => {
    if (!tripCode) return;
    const shareUrl = `${window.location.origin}/?join=${tripCode}`;
    const tripTitle = activeTrip?.meta?.title || 'Nomadic';
    const shareData = {
      title: `${tripTitle} — Nomadic`,
      text: `Присоединяйтесь к путеводителю «${tripTitle}» в Nomadic!\nКод поездки: ${tripCode}\n\n`,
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
  };

  useEffect(() => {
    const savedSize = localStorage.getItem('guide_fontsize') || '17px';
    setFontSizeState(savedSize);
    document.documentElement.style.setProperty('--reading-font-size', savedSize);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      
      const clickedOutsideDesktopFont = desktopFontMenuRef.current ? !desktopFontMenuRef.current.contains(target) : true;
      const clickedOutsideMobileFont = mobileFontMenuRef.current ? !mobileFontMenuRef.current.contains(target) : true;
      
      if (clickedOutsideDesktopFont && clickedOutsideMobileFont) {
        setShowFontSizeMenu(false);
      }

      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(target) &&
        (!badgeTriggerRef.current || !badgeTriggerRef.current.contains(target))
      ) {
        setShowMobileMenu(false);
        setShowFontSizeMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleCopyTripCode = () => {
    if (tripCode) {
      copyToClipboard(tripCode, 'Код скопирован: ' + tripCode);
      setShowMobileMenu(false);
    }
  };

  const handleTripCodeClick = () => {
    if (isDesktop) {
      handleCopyTripCode();
      return;
    }

    setShowMobileMenu(prev => !prev);
    setShowFontSizeMenu(false);
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 h-[var(--header-height)] pt-[env(safe-area-inset-top,0px)] transform-gpu bg-[var(--bg-color)] border-b border-[var(--border-color)] flex items-center justify-between px-4 md:px-0 md:pr-6 z-[100]">
        {/* Left Side: Brand Compass + Title and Desktop Badges */}
        <div className="flex items-center min-w-0 flex-1 md:flex-initial">
          {/* Desktop Brand Compass (100px square matching sidebar width with continuous right border) */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="hidden md:flex items-center justify-center w-[100px] h-[var(--header-height)] bg-transparent border-0 border-r border-[var(--border-color)] p-0 shrink-0 cursor-pointer active:scale-95 transition-transform"
            aria-label="В начало страницы"
            title="Nomadic — В начало страницы"
          >
            <CompassLoader size={34} showTicks={true} isStatic spinOnClick />
          </button>

          <div className="flex items-center gap-2.5 min-w-0 md:pl-6">
            {/* Mobile Compass Logo (32px with cardinal ticks and spin-on-click) */}
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="md:hidden shrink-0 bg-transparent border-none p-0 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
              aria-label="В начало страницы"
              title="Nomadic — В начало страницы"
            >
              <CompassLoader size={32} showTicks={true} isStatic spinOnClick />
            </button>

            <h1 className="text-[19px] md:text-[20px] font-bold tracking-[-0.025em] m-0 text-[var(--text-color)] truncate">
              {activeTrip?.meta?.title || 'Nomadic'}
            </h1>
          </div>
          
          {/* Desktop Trip Code Badge */}
          {tripCode && (
            <div 
              className="tabular-nums text-[11px] font-semibold text-[var(--accent-gold)] cursor-pointer hidden md:inline-flex items-center bg-[var(--highlight-bg)] border border-[var(--accent-gold)]/20 px-2.5 py-1 rounded-[12px] shrink-0 select-none hover:opacity-85 transition-opacity ml-3"
              onClick={handleCopyTripCode}
              title={`Код поездки: ${tripCode} (${netStatus.label}). Нажмите, чтобы скопировать`}
            >
              <div className={`w-1.5 h-1.5 rounded-full ${getNetDotColor()} mr-1.5 transition-colors`} title={netStatus.label}></div>
              <span>{tripCode}</span>
            </div>
          )}

          {/* Desktop Library Badge */}
          {libraryCode && (
            <div 
              className="tabular-nums text-[11px] font-semibold text-[var(--text-muted)] cursor-pointer hidden md:inline-flex items-center border border-[var(--border-color)] px-2.5 py-1 rounded-[12px] shrink-0 select-none hover:bg-[var(--highlight-bg)] transition-colors ml-2"
              onClick={() => copyToClipboard(libraryCode, 'Код библиотеки скопирован: ' + libraryCode)}
              title="Код библиотеки. Нажмите, чтобы скопировать"
            >
              <Library className="w-3.5 h-3.5 mr-1 opacity-70" />
              <span>{libraryCode}</span>
            </div>
          )}

          {/* Desktop Weather Badge */}
          {weather && !weatherError && (
            <div 
              className="cursor-pointer hidden md:inline-flex items-center gap-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] px-2.5 py-1 rounded-[12px] shrink-0 select-none shadow-xs hover:bg-[var(--highlight-bg)] transition-colors ml-2"
              onClick={() => setActivePanel('weather')}
              title="Погода"
            >
              <div className="flex items-center justify-center">
                {getWeatherIcon(weather.current_weather.weathercode, "w-[14px] h-[14px]")}
              </div>
              <span className="text-[11px] font-bold text-[var(--text-color)] tabular-nums">
                {Math.round(weather.current_weather.temperature)}°
              </span>
            </div>
          )}
        </div>

        {/* Mobile Right Badges: Weather + Trip Code Pill Menu */}
        <div className="flex md:hidden items-center gap-2 ml-auto shrink-0">
          {weather && !weatherError && (
            <div 
              className="cursor-pointer inline-flex items-center gap-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] px-2 py-1 rounded-[12px] shrink-0 select-none shadow-sm hover:bg-[var(--highlight-bg)] transition-colors"
              onClick={() => setActivePanel('weather')}
              title="Погода"
            >
              <div className="flex items-center justify-center">
                {getWeatherIcon(weather.current_weather.weathercode, "w-[14px] h-[14px]")}
              </div>
              <span className="text-[11px] font-bold text-[var(--text-color)] tabular-nums">
                {Math.round(weather.current_weather.temperature)}°
              </span>
            </div>
          )}

          {tripCode && (
            <div 
              ref={badgeTriggerRef}
              className="tabular-nums text-[11px] font-semibold text-[var(--accent-gold)] cursor-pointer inline-flex items-center bg-[var(--highlight-bg)] px-2.5 py-1 rounded-[12px] shrink-0 select-none active:scale-95 transition-transform"
              onClick={handleTripCodeClick}
              title={`Код: ${tripCode} (${netStatus.label}). Нажмите для меню`}
            >
              <ChevronDown className={`w-3.5 h-3.5 mr-1 opacity-70 transition-transform duration-200 ${showMobileMenu ? 'rotate-180' : ''}`} />
              <div className={`w-1.5 h-1.5 rounded-full ${getNetDotColor()} mr-1.5 transition-colors`} title={netStatus.label}></div>
              <span>{tripCode}</span>
            </div>
          )}
        </div>
        
        {/* Desktop Controls */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0">
          {isTripAdmin && (
            <button 
              onClick={() => setShowUpdateModal(true)}
              className="bg-transparent border-none text-[var(--text-muted)] cursor-pointer p-0 w-9 h-9 rounded-xl flex items-center justify-center hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors opacity-80 hover:opacity-100"
              title="Обновить гайд" aria-label="Обновить гайд"
            >
              <FileEdit className="w-5 h-5" />
            </button>
          )}
          {libraryCode && (
            <button 
              onClick={() => setShowLibrary(true)}
              className="bg-transparent border-none text-[var(--text-muted)] cursor-pointer p-0 w-9 h-9 rounded-xl flex items-center justify-center hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors opacity-80 hover:opacity-100"
              title="Библиотека" aria-label="Библиотека"
            >
              <Library className="w-5 h-5" />
            </button>
          )}

          {/* Desktop Font Size Menu */}
          <div className="relative" ref={desktopFontMenuRef}>
            <button 
              onClick={() => setShowFontSizeMenu(!showFontSizeMenu)}
              className="bg-transparent border-none text-[var(--text-color)] cursor-pointer p-0 w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--highlight-bg)] transition-colors font-serif font-semibold text-[18px]"
              title="Размер шрифта" aria-label="Изменить размер шрифта"
            >
              Aa
            </button>

            {showFontSizeMenu && (
              <div className="absolute right-0 top-full mt-2 w-[180px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.15)] py-2 flex flex-col z-[1000]">
                {FONT_SIZE_OPTIONS.map(opt => (
                  <button
                    key={opt.size}
                    onClick={() => setFontSize(opt.size)}
                    className="px-5 py-3 text-left w-full bg-transparent border-none cursor-pointer transition-colors flex items-center justify-between text-[16px] text-[var(--text-color)] hover:bg-[var(--highlight-bg)]"
                  >
                    {opt.label}
                    {fontSize === opt.size && <span className="w-2 h-2 rounded-full bg-[var(--accent-color)]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button 
            onClick={handleShareTrip} 
            className="bg-transparent border-none text-[var(--text-color)] cursor-pointer p-0 w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--highlight-bg)] transition-colors opacity-80 hover:opacity-100"
            title="Поделиться поездкой" aria-label="Поделиться поездкой"
          >
            <Share2 className="w-5 h-5" />
          </button>
          <button 
            onClick={toggleTheme} 
            className="bg-transparent border-none text-[var(--text-color)] cursor-pointer p-0 w-9 h-9 rounded-xl flex items-center justify-center hover:bg-[var(--highlight-bg)] transition-colors opacity-80 hover:opacity-100"
            title="Переключить тему" aria-label="Переключить тему"
          >
            {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </button>
          <button 
            onClick={logout} 
            className="bg-transparent border-none text-[var(--text-muted)] cursor-pointer p-0 w-9 h-9 rounded-xl flex items-center justify-center hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors opacity-80 hover:opacity-100"
            title="Сменить поездку" aria-label="Выйти"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile Trip Dropdown Menu */}
        {showMobileMenu && (
          <div 
            ref={mobileMenuRef}
            className="fixed right-4 top-[56px] w-[240px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.15)] py-2 flex flex-col z-[1001] md:hidden"
          >
            {/* --- GROUP 1: Core Navigation & Content --- */}
            {libraryCode && (
              <button 
                className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
                onClick={() => {
                  setShowMobileMenu(false);
                  setShowLibrary(true);
                }}
              >
                <Library className="w-[18px] h-[18px] text-[var(--text-muted)]" />
                <span>Библиотека</span>
              </button>
            )}
            {isTripAdmin && (
              <button 
                className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
                onClick={() => {
                  setShowMobileMenu(false);
                  setShowUpdateModal(true);
                }}
              >
                <FileEdit className="w-[18px] h-[18px] text-[var(--text-muted)]" />
                <span>Обновить гайд</span>
              </button>
            )}

            <div className="h-px bg-[var(--border-color)] my-1" />

            {/* --- GROUP 2: View / Appearance --- */}
            <div className="relative" ref={mobileFontMenuRef}>
              <button 
                type="button"
                className="flex items-center justify-between w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
                onClick={() => {
                  setShowFontSizeMenu(prev => !prev);
                }}
              >
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-[16px] w-[18px] text-center font-serif text-[var(--text-muted)]">Aa</span>
                  <span>Размер текста</span>
                </div>
                <ChevronRight className={`w-4 h-4 text-[var(--text-muted)] transition-transform duration-200 ${showFontSizeMenu ? 'rotate-90' : ''}`} />
              </button>

              {showFontSizeMenu && (
                <div className="absolute right-2 top-full mt-1 w-[190px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-[0_6px_24px_rgba(0,0,0,0.18)] py-2 flex flex-col z-[1005]">
                  {FONT_SIZE_OPTIONS.map(opt => (
                    <button
                      key={opt.size}
                      type="button"
                      onClick={() => setFontSize(opt.size)}
                      className="px-4 py-2.5 text-left w-full bg-transparent border-none cursor-pointer transition-colors flex items-center justify-between text-[14px] text-[var(--text-color)] hover:bg-[var(--highlight-bg)]"
                    >
                      <span>{opt.label}</span>
                      {fontSize === opt.size && <span className="w-2 h-2 rounded-full bg-[var(--accent-color)]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                toggleTheme();
              }}
            >
              {theme === 'light' ? <Moon className="w-[18px] h-[18px] text-[var(--text-muted)]" /> : <Sun className="w-[18px] h-[18px] text-[var(--text-muted)]" />}
              <span>{theme === 'light' ? 'Темная тема' : 'Светлая тема'}</span>
            </button>

            <div className="h-px bg-[var(--border-color)] my-1" />

            {/* --- GROUP 3: Sharing --- */}
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                setShowMobileMenu(false);
                handleShareTrip();
              }}
            >
              <Share2 className="w-[18px] h-[18px] text-[var(--text-muted)]" />
              <span>Поделиться</span>
            </button>
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                handleCopyTripCode();
              }}
            >
              <Copy className="w-[18px] h-[18px] text-[var(--text-muted)]" />
              <span>Код поездки</span>
            </button>
            {libraryCode && (
              <button 
                className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
                onClick={() => {
                  copyToClipboard(libraryCode, 'Код библиотеки скопирован: ' + libraryCode);
                  setShowMobileMenu(false);
                }}
              >
                <Copy className="w-[18px] h-[18px] text-[var(--text-muted)]" />
                <span>Код библиотеки</span>
              </button>
            )}

            <div className="h-px bg-[var(--border-color)] my-1" />

            {/* --- GROUP 4: Exit --- */}
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-muted)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                setShowMobileMenu(false);
                logout();
              }}
            >
              <LogOut className="w-[18px] h-[18px]" />
              <span>Выйти</span>
            </button>
          </div>
        )}
      </header>
      
      {showUpdateModal && tripCode && (
        <UpdateGuideModal tripCode={tripCode} onClose={() => setShowUpdateModal(false)} />
      )}
      
      {/* Reading Progress Bar */}
      <ReadingProgress />
    </>
  );
};

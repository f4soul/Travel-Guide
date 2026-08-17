import { Moon, Sun, LogOut, Copy, ChevronDown, Library, Share2, FileEdit } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { useEffect, useState, useRef } from 'react';
import { ReadingProgress } from './ReadingProgress';
import { UpdateGuideModal } from '../modals/UpdateGuideModal';
import { copyToClipboard } from '../../lib/toast';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useWeather } from '../../hooks/useWeather';
import { getWeatherIcon } from '../modals/WeatherPanel';

export const TopNav = () => {
  const { tripCode, libraryCode, theme, setTheme, logout } = useAppStore();
  const { setShowLibrary, setActivePanel } = useUiStore();
  const { weather, loading: weatherLoading, error: weatherError } = useWeather();
  const [showFontSizeMenu, setShowFontSizeMenu] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [fontSize, setFontSizeState] = useState('17px');
  const isDesktop = useIsDesktop();
  
  const fontMenuRef = useRef<HTMLDivElement>(null);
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
    const shareUrl = window.location.origin;
    const shareData = {
      title: 'Путеводитель',
      text: `Присоединяйтесь к моему путеводителю!\nКод поездки: ${tripCode}\n\n`,
      url: shareUrl,
    };
    
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        copyToClipboard(tripCode, 'Код скопирован: ' + tripCode);
      }
    } catch (err) {
      console.log('Error sharing', err);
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
      if (fontMenuRef.current && !fontMenuRef.current.contains(target)) {
        setShowFontSizeMenu(false);
      }
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(target) &&
        (!badgeTriggerRef.current || !badgeTriggerRef.current.contains(target))
      ) {
        setShowMobileMenu(false);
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
      <header className="fixed top-0 left-0 right-0 h-[var(--header-height)] pt-[env(safe-area-inset-top,0px)] transform-gpu bg-[var(--bg-color)] border-b border-[var(--border-color)] flex items-center justify-between px-6 z-[100] md:left-[100px]">
        <div className="flex items-center flex-1 min-w-0">
          <h1 className="text-[20px] font-bold tracking-[-0.025em] m-0 text-[var(--text-color)] truncate mr-3">Путеводитель</h1>
          
          {weather && !weatherLoading && !weatherError && (
            <div 
              className="cursor-pointer inline-flex items-center gap-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] px-2 py-1 rounded-[12px] shrink-0 ml-auto md:ml-2 select-none shadow-sm hover:bg-[var(--highlight-bg)] transition-colors order-2 md:order-4"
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
              className="tabular-nums text-[11px] font-semibold text-[var(--accent-gold)] cursor-pointer inline-flex items-center bg-[var(--highlight-bg)] px-2 py-1 rounded-[12px] shrink-0 ml-2 md:ml-0 select-none order-3 md:order-2"
              onClick={handleTripCodeClick}
              title={isDesktop ? "Нажмите, чтобы скопировать" : "Нажмите для меню"}
            >
              <ChevronDown className="w-3.5 h-3.5 mr-1 opacity-70 md:hidden" />
              <div className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1.5" title="Подключение"></div>
              <span>{tripCode}</span>
            </div>
          )}
          {libraryCode && (
            <div 
              className="tabular-nums text-[11px] font-semibold text-[var(--text-muted)] cursor-pointer hidden md:inline-flex items-center border border-[var(--border-color)] px-2 py-1 rounded-[12px] shrink-0 ml-2 select-none order-4 md:order-3"
              onClick={() => copyToClipboard(libraryCode, 'Код библиотеки скопирован: ' + libraryCode)}
              title="Код библиотеки. Нажмите, чтобы скопировать"
            >
              <Library className="w-3.5 h-3.5 mr-1 opacity-70" />
              <span>{libraryCode}</span>
            </div>
          )}
        </div>
        
        <div className="flex items-center gap-2 shrink-0 relative" ref={fontMenuRef}>
          {/* Desktop Controls */}
          <div className="hidden md:flex items-center gap-2">
            {libraryCode && (
              <button 
                onClick={() => setShowLibrary(true)}
                className="bg-transparent border-none text-[var(--text-muted)] cursor-pointer p-0 w-9 h-9 flex items-center justify-center hover:text-[var(--text-color)] transition-colors opacity-70 hover:opacity-100"
                title="Библиотека" aria-label="Библиотека"
              >
                <Library className="w-5 h-5" />
              </button>
            )}
            <button 
              onClick={() => setShowFontSizeMenu(!showFontSizeMenu)}
              className="bg-transparent border-none text-[var(--text-color)] cursor-pointer p-0 w-9 h-9 flex items-center justify-center hover:opacity-80 transition-opacity font-serif font-semibold text-[18px]"
              title="Размер шрифта" aria-label="Изменить размер шрифта"
            >
              Aa
            </button>
            <button 
              onClick={handleShareTrip} 
              className="bg-transparent border-none text-[var(--text-color)] cursor-pointer p-0 w-9 h-9 flex items-center justify-center hover:opacity-80 transition-opacity"
              title="Поделиться поездкой" aria-label="Поделиться поездкой"
            >
              <Share2 className="w-5 h-5" />
            </button>
            <button 
              onClick={toggleTheme} 
              className="bg-transparent border-none text-[var(--text-color)] cursor-pointer p-0 w-9 h-9 flex items-center justify-center hover:opacity-80 transition-opacity"
              title="Переключить тему" aria-label="Переключить тему"
            >
              {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </button>
            <button 
              onClick={logout} 
              className="bg-transparent border-none text-[var(--text-muted)] cursor-pointer p-0 w-9 h-9 flex items-center justify-center hover:text-[var(--text-color)] transition-colors opacity-70 hover:opacity-100"
              title="Сменить поездку" aria-label="Выйти"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>

          {/* Font Size Menu (Shared desktop/mobile) */}
          {showUpdateModal && tripCode && (
        <UpdateGuideModal tripCode={tripCode} onClose={() => setShowUpdateModal(false)} />
      )}
      {showFontSizeMenu && (
            <div className="absolute right-0 top-full mt-2 w-[180px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.15)] py-2 flex flex-col z-[1000]">
              {[
                { size: '15px', label: 'Мелкий' },
                { size: '17px', label: 'Обычный' },
                { size: '19px', label: 'Крупный' },
                { size: '22px', label: 'Очень крупный' },
              ].map(opt => (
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

        {/* Mobile Trip Dropdown Menu */}
        {showMobileMenu && (
          <div 
            ref={mobileMenuRef}
            className="fixed right-6 top-[60px] w-[220px] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.15)] py-2 flex flex-col z-[1001] md:hidden"
          >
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
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                handleCopyTripCode();
              }}
            >
              <Copy className="w-[18px] h-[18px] text-[var(--text-muted)]" />
              <span>Скопировать код поездки</span>
            </button>
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                setShowMobileMenu(false);
                setShowUpdateModal(true);
              }}
            >
              <FileEdit className="w-[18px] h-[18px] text-[var(--text-muted)]" />
              <span>Обновить содержимое гайда</span>
            </button>
            {libraryCode && (
              <button 
                className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
                onClick={() => {
                  copyToClipboard(libraryCode, 'Код библиотеки скопирован: ' + libraryCode);
                  setShowMobileMenu(false);
                }}
              >
                <Library className="w-[18px] h-[18px] text-[var(--text-muted)]" />
                <span>Скопировать код библ.</span>
              </button>
            )}
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                setShowMobileMenu(false);
                setShowFontSizeMenu(true);
              }}
            >
              <span className="font-semibold text-[16px] w-[18px] text-center font-serif text-[var(--text-muted)]">Aa</span>
              <span>Размер текста</span>
            </button>
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                setShowMobileMenu(false);
                handleShareTrip();
              }}
            >
              <Share2 className="w-[18px] h-[18px] text-[var(--text-muted)]" />
              <span>Поделиться поездкой</span>
            </button>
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
            <button 
              className="flex items-center gap-3 w-full text-left px-4 py-3 bg-transparent border-none cursor-pointer text-[var(--text-muted)] hover:bg-[var(--highlight-bg)] text-[15px]"
              onClick={() => {
                setShowMobileMenu(false);
                logout();
              }}
            >
              <LogOut className="w-[18px] h-[18px]" />
              <span>Выйти из поездки</span>
            </button>
          </div>
        )}
      </header>
      
      {/* Reading Progress Bar */}
      <ReadingProgress />
    </>
  );
};

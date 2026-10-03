import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Settings, X, Smartphone, Info } from 'lucide-react';
import { useGeolocationPermission } from '../../hooks/useGeolocationPermission';
import { showToast } from '../../lib/toast';

const STORAGE_KEY = 'geo_permission_prompt_dismissed';
const GRANTED_KEY = 'geo_permission_granted';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Component that proactively prompts the user for geolocation access
 * when the PWA is first opened or installed.
 * 
 * Behavior:
 * - Only shows in standalone (PWA) mode
 * - Only shows if permission state is 'prompt' (never asked) or 'denied'
 * - For 'prompt': shows a friendly request to allow geolocation
 * - For 'denied': shows instructions to go to settings
 * - Dismissed state stored in localStorage with 7-day cooldown
 */
export const GeolocationPermissionPrompt = () => {
  const { permissionState, isStandalone, isIOS, isAndroid, requestPermission, recheckPermission } = useGeolocationPermission();
  const [isVisible, setIsVisible] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    // Only show in PWA standalone mode
    if (!isStandalone) return;

    // Don't show if permission already granted
    if (permissionState === 'granted' || permissionState === 'unsupported') return;

    // On iOS PWA, navigator.permissions fails, so it's always 'prompt'. 
    // If the user already granted it via this custom prompt, don't show it again.
    if (localStorage.getItem(GRANTED_KEY) === 'true') return;

    // Check cooldown
    const dismissedAt = localStorage.getItem(STORAGE_KEY);
    if (dismissedAt) {
      const elapsed = Date.now() - parseInt(dismissedAt, 10);
      if (elapsed < DISMISS_COOLDOWN_MS) return;
    }

    // Delay showing to not conflict with welcome screen
    const timer = setTimeout(() => setIsVisible(true), 2500);
    return () => clearTimeout(timer);
  }, [isStandalone, permissionState]);

  // Re-check permission when app returns to foreground (user might have changed settings)
  useEffect(() => {
    if (!isStandalone) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        recheckPermission().then((state) => {
          if (state === 'granted') {
            setIsVisible(false);
            localStorage.setItem(GRANTED_KEY, 'true');
            showToast('Доступ к геолокации получен!');
          }
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isStandalone, recheckPermission]);

  const handleDismiss = () => {
    setIsVisible(false);
    localStorage.setItem(STORAGE_KEY, Date.now().toString());
  };

  const handleAllow = async () => {
    setIsRequesting(true);
    try {
      const result = await requestPermission();
      if (result === 'granted') {
        setIsVisible(false);
        localStorage.setItem(GRANTED_KEY, 'true');
        showToast('Геолокация включена!');
      } else if (result === 'denied') {
        // User denied — will update to show settings instructions
        showToast('Доступ отклонён. Можно изменить в настройках.');
      }
    } catch {
      showToast('Не удалось запросить доступ');
    } finally {
      setIsRequesting(false);
    }
  };

  // Determine what instructions to show for denied state
  const getSettingsInstructions = (): { path: string; platform: string } => {
    if (isIOS) {
      return {
        platform: 'iOS',
        path: 'Настройки → Конфиденциальность → Геолокация → Nomadic',
      };
    }
    if (isAndroid) {
      return {
        platform: 'Android',
        path: 'Настройки → Приложения → Nomadic → Разрешения → Местоположение',
      };
    }
    return {
      platform: '',
      path: 'Настройки браузера → Разрешения сайта → Геолокация',
    };
  };

  if (!isVisible) return null;

  const isDenied = permissionState === 'denied';
  const { path, platform } = getSettingsInstructions();

  return (
    <AnimatePresence>
      {/* 1. Outer container (positioning layer): fixed, z-[300], coordinates, pointer-events-none, zero CSS transitions */}
      <div className="fixed inset-0 z-[300] flex items-end justify-center p-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] pointer-events-none">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.18 } }}
          className="fixed inset-0 bg-black/20 backdrop-blur-sm pointer-events-auto"
          onClick={handleDismiss}
        />

        {/* 2. Inner container (animation layer): pointer-events-auto, transform-gpu, spring physics */}
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: "easeInOut" } }}
          transition={{ type: "spring", stiffness: 450, damping: 32, mass: 0.8 }}
          className="pointer-events-auto transform-gpu will-change-[transform,opacity] relative w-full max-w-sm bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-2xl overflow-hidden z-10"
        >
          {/* Close button */}
          <button
            onClick={handleDismiss}
            className="absolute top-3 right-3 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-color)] bg-transparent border-none cursor-pointer rounded-full hover:bg-[var(--highlight-bg)] transition-colors z-10"
          >
            <X className="w-4 h-4" />
          </button>

          {isDenied ? (
            // PERMISSION DENIED — Show settings instructions
            <div className="p-5 pt-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-yellow-500/10 rounded-xl flex items-center justify-center shrink-0">
                  <Settings className="w-5 h-5 text-yellow-500" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-color)]">Геолокация отключена</h3>
                  <p className="text-xs text-[var(--text-muted)]">Для точных карт и погоды</p>
                </div>
              </div>

              <div className="bg-yellow-500/5 border border-yellow-500/15 rounded-xl p-3 mb-4">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-yellow-500 shrink-0 mt-0.5" />
                  <div className="text-xs text-[var(--text-color)] leading-relaxed">
                    {isIOS ? (
                      <>
                        На iOS PWA-приложения имеют <strong>отдельные разрешения</strong> от Safari.
                        Даже если вы разрешили геолокацию в браузере, нужно разрешить отдельно в PWA.
                      </>
                    ) : (
                      <>
                        Доступ к геолокации был отклонён. Чтобы изменить, нужно перейти в настройки{' '}
                        {platform && <strong>{platform}</strong>}.
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-[var(--highlight-bg)] rounded-xl p-3 mb-4">
                <p className="text-xs font-medium text-[var(--text-color)] mb-1">Путь к настройкам:</p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{path}</p>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleDismiss}
                  className="flex-1 h-10 rounded-xl bg-[var(--highlight-bg)] text-[var(--text-color)] text-sm font-medium hover:bg-[var(--border-color)] transition-colors cursor-pointer border-none"
                >
                  Позже
                </button>
                <button
                  onClick={() => {
                    // On some platforms we can't open settings directly,
                    // but we can try. The user will need to do it manually.
                    recheckPermission();
                    handleDismiss();
                  }}
                  className="flex-1 h-10 rounded-xl bg-[var(--accent-color)] text-white text-sm font-bold hover:opacity-90 transition-opacity cursor-pointer border-none"
                >
                  Я изменил
                </button>
              </div>
            </div>
          ) : (
            // PERMISSION PROMPT — First-time request
            <div className="p-5 pt-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-[var(--accent-color)]/10 rounded-xl flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5 text-[var(--accent-color)]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-color)]">Разрешить геолокацию?</h3>
                  <p className="text-xs text-[var(--text-muted)]">Для карт, погоды и заметок</p>
                </div>
              </div>

              <div className="space-y-2 mb-4">
                <div className="flex items-start gap-2 text-xs text-[var(--text-color)] leading-relaxed">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0 mt-0.5" />
                  <span>Точное местоположение на карте</span>
                </div>
                <div className="flex items-start gap-2 text-xs text-[var(--text-color)] leading-relaxed">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0 mt-0.5" />
                  <span>Погода по вашей позиции</span>
                </div>
                <div className="flex items-start gap-2 text-xs text-[var(--text-color)] leading-relaxed">
                  <Info className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0 mt-0.5" />
                  <span>Привязка заметок к месту</span>
                </div>
              </div>

              {isIOS && (
                <div className="bg-blue-500/5 border border-blue-500/15 rounded-xl p-3 mb-4">
                  <p className="text-xs text-blue-600 dark:text-blue-400 leading-relaxed">
                    На iOS PWA запрашивает доступ отдельно от Safari. Нажмите «Разрешить» ниже.
                  </p>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  onClick={handleDismiss}
                  className="flex-1 h-10 rounded-xl bg-[var(--highlight-bg)] text-[var(--text-color)] text-sm font-medium hover:bg-[var(--border-color)] transition-colors cursor-pointer border-none"
                >
                  Не сейчас
                </button>
                <button
                  onClick={handleAllow}
                  disabled={isRequesting}
                  className="flex-1 h-10 rounded-xl bg-[var(--accent-color)] text-white text-sm font-bold hover:opacity-90 transition-opacity cursor-pointer border-none disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isRequesting ? 'Запрос…' : 'Разрешить'}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

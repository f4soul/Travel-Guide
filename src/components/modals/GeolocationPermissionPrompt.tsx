import { useState, useEffect, Fragment, useRef } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Settings, X, Smartphone, Info } from 'lucide-react';
import { useGeolocationPermission } from '../../hooks/useGeolocationPermission';
import { useScrollLock } from '../../hooks/useScrollLock';
import { showToast } from '../../lib/toast';
import { modalPanel, backdropFade } from '../../lib/motionPresets';

const STORAGE_KEY = 'geo_permission_prompt_dismissed';
const GRANTED_KEY = 'geo_permission_granted';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Component that proactively prompts the user for geolocation access
 * when the PWA is first opened or installed.
 *
 * Built on the Monolithic Spring Pattern (@headlessui/react Dialog + Framer Motion).
 */
export const GeolocationPermissionPrompt = () => {
  const { permissionState, isStandalone, isIOS, isAndroid, requestPermission, recheckPermission } =
    useGeolocationPermission();
  const [isVisible, setIsVisible] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useScrollLock(isVisible);

  useEffect(() => {
    if (!isStandalone) return;
    if (permissionState === 'granted' || permissionState === 'unsupported') return;
    if (localStorage.getItem(GRANTED_KEY) === 'true') return;

    const dismissedAt = localStorage.getItem(STORAGE_KEY);
    if (dismissedAt) {
      const elapsed = Date.now() - parseInt(dismissedAt, 10);
      if (elapsed < DISMISS_COOLDOWN_MS) return;
    }

    const timer = setTimeout(() => setIsVisible(true), 2500);
    return () => clearTimeout(timer);
  }, [isStandalone, permissionState]);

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
    if (isRequesting) return;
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
        showToast('Доступ отклонён. Можно изменить в настройках.');
      }
    } catch {
      showToast('Не удалось запросить доступ');
    } finally {
      setIsRequesting(false);
    }
  };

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

  const isDenied = permissionState === 'denied';
  const { path, platform } = getSettingsInstructions();

  return (
    <AnimatePresence>
      {isVisible && (
        <Dialog
          as="div"
          className="relative z-[500]"
          open={isVisible}
          onClose={handleDismiss}
          initialFocus={cancelButtonRef}
          static
        >
          {/* Backdrop */}
          <motion.div
            {...backdropFade}
            className="fixed inset-0 bg-slate-900/35 dark:bg-black/70 backdrop-blur-sm pointer-events-auto transform-gpu will-change-[transform,opacity]"
            aria-hidden="true"
          />

          {/* Positioning container: strictly NO overflow-y-auto */}
          <div className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
            <DialogPanel as={Fragment}>
              <motion.div
                data-modal-layer="true"
                role="dialog"
                aria-modal="true"
                {...modalPanel}
                className="w-full max-w-sm pointer-events-auto relative bg-[var(--surface-color)] border-t sm:border border-[var(--border-color)] rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl overflow-hidden flex flex-col px-5 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:p-6 isolate transform-gpu will-change-[transform,opacity] antialiased [backface-visibility:hidden]"
              >
                {/* Mobile Handle */}
                <div className="w-10 h-1 bg-[var(--border-color)] rounded-full mx-auto mb-3 sm:hidden shrink-0" />

                {/* Close button */}
                <button
                  type="button"
                  onClick={handleDismiss}
                  disabled={isRequesting}
                  className="absolute top-4 right-4 p-2 text-[var(--text-muted)] hover:text-[var(--text-color)] bg-transparent border-none cursor-pointer rounded-xl hover:bg-[var(--highlight-bg)] transition-colors active:scale-90 z-10 disabled:opacity-40"
                  aria-label="Закрыть"
                >
                  <X className="w-4 h-4" />
                </button>

                {isDenied ? (
                  <div>
                    <div className="flex items-center gap-3 mb-4 pr-6">
                      <div className="w-10 h-10 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-center shrink-0">
                        <Settings className="w-5 h-5 text-amber-500" />
                      </div>
                      <div>
                        <DialogTitle
                          as="h3"
                          className="text-lg sm:text-[19px] font-bold text-[var(--text-color)] tracking-tight leading-snug"
                        >
                          Геолокация отключена
                        </DialogTitle>
                        <p className="text-xs font-medium text-[var(--text-muted)] mt-0.5 leading-snug">Для точных карт и погоды</p>
                      </div>
                    </div>

                    <div className="bg-amber-500/5 border border-amber-500/15 rounded-xl p-3.5 mb-3.5">
                      <div className="flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <div className="text-xs text-[var(--text-color)] leading-relaxed">
                          {isIOS ? (
                            <>
                              На iOS PWA-приложения имеют <strong>отдельные разрешения</strong> от
                              Safari. Даже если вы разрешили геолокацию в браузере, нужно разрешить
                              отдельно в PWA.
                            </>
                          ) : (
                            <>
                              Доступ к геолокации был отклонён. Чтобы изменить, нужно перейти в
                              настройки {platform && <strong>{platform}</strong>}.
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="bg-[var(--highlight-bg)] border border-[var(--border-color)] rounded-xl p-3.5 mb-4">
                      <p className="text-xs font-semibold text-[var(--text-color)] mb-1">
                        Путь к настройкам:
                      </p>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">{path}</p>
                    </div>

                    <div className="flex gap-2.5">
                      <button
                        ref={cancelButtonRef}
                        type="button"
                        onClick={handleDismiss}
                        className="flex-1 h-[42px] rounded-xl bg-[var(--highlight-bg)] border border-[var(--border-color)] text-[var(--text-color)] text-sm font-semibold hover:bg-[var(--border-color)] active:scale-95 transition-colors cursor-pointer"
                      >
                        Позже
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          recheckPermission();
                          handleDismiss();
                        }}
                        className="flex-1 h-[42px] rounded-xl bg-[var(--accent-color)] text-white text-sm font-semibold hover:opacity-90 active:scale-95 transition-[opacity,transform] cursor-pointer border-none shadow-sm"
                      >
                        Я изменил
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center gap-3 mb-4 pr-6">
                      <div className="w-10 h-10 bg-[var(--accent-color)]/10 border border-[var(--accent-color)]/20 rounded-xl flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5 text-[var(--accent-color)]" />
                      </div>
                      <div>
                        <DialogTitle
                          as="h3"
                          className="text-lg sm:text-[19px] font-bold text-[var(--text-color)] tracking-tight leading-snug"
                        >
                          Разрешить геолокацию?
                        </DialogTitle>
                        <p className="text-xs font-medium text-[var(--text-muted)] mt-0.5 leading-snug">
                          Для карт, погоды и заметок
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5 mb-4">
                      <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--text-color)] leading-relaxed">
                        <MapPin className="w-4 h-4 text-[var(--accent-color)] shrink-0 mt-0.5" />
                        <span>Точное местоположение на карте</span>
                      </div>
                      <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--text-color)] leading-relaxed">
                        <Smartphone className="w-4 h-4 text-[var(--accent-color)] shrink-0 mt-0.5" />
                        <span>Погода по вашей позиции</span>
                      </div>
                      <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--text-color)] leading-relaxed">
                        <Info className="w-4 h-4 text-[var(--accent-color)] shrink-0 mt-0.5" />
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

                    <div className="flex gap-2.5">
                      <button
                        ref={cancelButtonRef}
                        type="button"
                        onClick={handleDismiss}
                        disabled={isRequesting}
                        className="flex-1 h-[42px] rounded-xl bg-[var(--highlight-bg)] border border-[var(--border-color)] text-[var(--text-color)] text-sm font-semibold hover:bg-[var(--border-color)] active:scale-95 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Не сейчас
                      </button>
                      <button
                        type="button"
                        onClick={handleAllow}
                        disabled={isRequesting}
                        className="flex-1 h-[42px] rounded-xl bg-[var(--accent-color)] text-white text-sm font-semibold hover:opacity-90 active:scale-95 transition-[opacity,transform] cursor-pointer border-none shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isRequesting ? 'Запрос…' : 'Разрешить'}
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            </DialogPanel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

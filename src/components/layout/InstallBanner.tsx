import { useState, useEffect } from 'react';
import { X, Share, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { useAppStore } from '../../store/useAppStore';

const DISMISS_DAYS = 14;

export const InstallBanner = () => {
  const { canInstall, isIOS, isStandalone, promptInstall } = useInstallPrompt();
  const [isVisible, setIsVisible] = useState(false);
  const { tripCode } = useAppStore();

  useEffect(() => {
    // We only show it if the user has engaged (has a trip code loaded)
    if (!tripCode) return;

    // Check if dismissed recently
    const dismissedAt = localStorage.getItem('installBannerDismissedAt');
    if (dismissedAt) {
      const dismissTime = parseInt(dismissedAt, 10);
      const now = Date.now();
      if (now - dismissTime < DISMISS_DAYS * 24 * 60 * 60 * 1000) {
        return; // still hidden
      }
    }

    if (!isStandalone && (canInstall || isIOS)) {
      // Delay slightly so it doesn't pop up immediately on load
      const timer = setTimeout(() => setIsVisible(true), 3000);
      return () => clearTimeout(timer);
    }
  }, [canInstall, isIOS, isStandalone, tripCode]);

  const handleDismiss = () => {
    setIsVisible(false);
    localStorage.setItem('installBannerDismissedAt', Date.now().toString());
  };

  return (
    // 1. Outer container (positioning layer):
    // Strictly responsible for screen placement, pointer-events-none, NO CSS transitions
    <div className="fixed bottom-[calc(16px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 md:bottom-6 md:left-auto md:right-6 md:-translate-x-0 w-[calc(100%-32px)] max-w-sm z-[150] pointer-events-none">
      <AnimatePresence>
        {isVisible && (
          // 2. Inner container (animation layer):
          // pointer-events-auto, transform-gpu, spring physics appearance & fast asymmetrical exit
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: "easeInOut" } }}
            transition={{ type: "spring", stiffness: 450, damping: 32, mass: 0.8 }}
            className="pointer-events-auto transform-gpu will-change-[transform,opacity] bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] p-4 rounded-2xl shadow-xl flex flex-col gap-3 relative"
          >
            <button 
              onClick={handleDismiss}
              className="absolute top-2 right-2 p-1 text-[var(--text-muted)] hover:text-[var(--text-color)] bg-transparent border-none cursor-pointer rounded-full hover:bg-[var(--highlight-bg)] transition-colors"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>

            {canInstall ? (
              // Android / Desktop standard install
              <div className="flex items-center justify-between gap-4 mt-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-[var(--accent-color)] rounded-xl flex items-center justify-center shrink-0">
                    <Download className="w-5 h-5 text-white" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-[var(--text-color)]">Установить приложение</span>
                    <span className="text-xs text-[var(--text-muted)]">Добавьте гид на главный экран для быстрого доступа</span>
                  </div>
                </div>
                <button 
                  onClick={() => { promptInstall(); handleDismiss(); }}
                  className="px-3 py-1.5 bg-[var(--accent-color)] text-white text-xs font-bold rounded-lg whitespace-nowrap border-none cursor-pointer hover:opacity-90 active:scale-95 transition-all"
                >
                  Установить
                </button>
              </div>
            ) : isIOS ? (
              // iOS Manual Install Instructions
              <div className="flex flex-col gap-2 mt-1">
                <span className="text-sm font-bold text-[var(--text-color)] text-center">Установить приложение</span>
                <span className="text-xs text-[var(--text-muted)] text-center leading-relaxed">
                  Установите гид на главный экран для быстрого доступа. Нажмите <Share className="w-3.5 h-3.5 inline align-sub text-blue-500 mx-0.5" /> и выберите <strong>«На экран «Домой»»</strong>
                </span>
              </div>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};


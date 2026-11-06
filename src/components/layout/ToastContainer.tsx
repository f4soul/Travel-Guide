import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { subscribeToasts, removeToast, ToastItem } from '../../lib/toast';
import { toastBottom, toastTop } from '../../lib/motionPresets';
import { useIsDesktop } from '../../hooks/useIsDesktop';

export const ToastContainer = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const isDesktop = useIsDesktop();
  const activeToast = toasts[toasts.length - 1] ?? null;

  useEffect(() => {
    return subscribeToasts(setToasts);
  }, []);

  // Рендерим тосты напрямую в document.body через Portal на z-[750],
  // чтобы они всегда оставались поверх любых модальных окон (Modal z-[500], ConfirmDialog z-[600]).
  // На мобильных (< 768px) — сверху по центру (toastTop, чистая вертикаль y).
  // На планшетах и десктопах (≥ 768px) — справа снизу (toastBottom, чистая вертикаль y без layout-проекции и диагональных скачков).
  const content = (
    <div
      className={`fixed z-[750] pointer-events-none flex flex-col ${
        isDesktop
          ? 'bottom-6 right-6 lg:bottom-8 lg:right-8 items-end'
          : 'top-[calc(16px+env(safe-area-inset-top,0px))] inset-x-0 items-center px-4'
      }`}
    >
      <AnimatePresence mode="wait" initial={false}>
        {activeToast && (
          <motion.div
            key={activeToast.id}
            {...(isDesktop ? toastBottom : toastTop)}
            onClick={() => removeToast(activeToast.id)}
            className="pointer-events-auto isolate antialiased bg-[var(--surface-color)] text-[var(--text-color)] border border-[var(--border-color)] px-5 py-2.5 rounded-full text-sm font-medium shadow-xl dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)] text-center max-w-[min(28rem,calc(100vw-32px))] break-words select-none cursor-pointer"
          >
            {activeToast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
};


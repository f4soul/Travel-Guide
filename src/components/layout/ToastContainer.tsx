import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { subscribeToasts, removeToast, ToastItem } from '../../lib/toast';

export const ToastContainer = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    return subscribeToasts(setToasts);
  }, []);

  return (
    // 1. Positioning layer: fixed, coordinates, pointer-events-none, zero CSS transitions
    <div className="fixed bottom-[calc(24px+env(safe-area-inset-bottom,0px))] md:bottom-8 left-1/2 -translate-x-1/2 z-[350] pointer-events-none flex flex-col items-center gap-2 max-w-sm w-full px-4">
      {/* mode="popLayout" pulls exiting elements out of normal flow into absolute positioning during exit */}
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          // 2. Animation layer: pointer-events-auto, GPU-isolated, spring physics, solid surface (eliminates backdrop-blur reset lag)
          <motion.div
            key={toast.id}
            layout="position"
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: "easeInOut" } }}
            transition={{ type: "spring", stiffness: 450, damping: 32, mass: 0.8 }}
            onClick={() => removeToast(toast.id)}
            className="pointer-events-auto isolate transform-gpu will-change-[transform,opacity] bg-[var(--surface-color)] text-[var(--text-color)] border border-[var(--border-color)] px-5 py-2.5 rounded-full text-sm font-medium shadow-xl dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)] text-center max-w-[calc(100vw-32px)] break-words select-none cursor-pointer"
          >
            {toast.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};

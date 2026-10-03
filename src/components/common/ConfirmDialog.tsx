import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useScrollLock } from '../../hooks/useScrollLock';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = 'Удалить',
  cancelLabel = 'Отмена',
  isDestructive = true,
  isLoading = false,
  onConfirm,
  onClose,
}) => {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  // Lock body scroll while dialog is open
  useScrollLock(isOpen);

  // Accessibility & Safety: Initial focus MUST be placed on Cancel button
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        cancelBtnRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle Escape key on capture phase so parent panels aren't closed
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    // 1. AnimatePresence is OUTSIDE the conditional rendering
    <AnimatePresence>
      {isOpen && (
        <div data-modal-layer="true">
          {/* Layer 1: Independent Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-xs pointer-events-auto"
            onClick={onClose}
          />

          {/* Layer 2: Independent Positioning Container + Animated Modal Panel */}
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-dialog-title"
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16, transition: { duration: 0.15, ease: 'easeIn' } }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="pointer-events-auto transform-gpu will-change-[transform,opacity] bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl sm:rounded-3xl p-6 max-w-sm w-full shadow-2xl relative select-none flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="confirm-dialog-title" className="text-lg sm:text-xl font-bold text-[var(--text-color)] mb-2.5">
                {title}
              </h3>

              {description && (
                <div className="text-xs sm:text-sm text-[var(--text-muted)] mb-6 leading-relaxed break-words">
                  {description}
                </div>
              )}

              <div className="flex gap-3 justify-end mt-auto">
                <button
                  ref={cancelBtnRef}
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-[var(--border-color)] text-[var(--text-color)] hover:bg-[var(--highlight-bg)] text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={isLoading}
                  className={`flex-1 py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer border-none shadow-sm disabled:opacity-50 ${
                    isDestructive
                      ? 'bg-red-500 hover:bg-red-600 active:bg-red-700 text-white'
                      : 'bg-[var(--accent-color)] hover:opacity-90 active:scale-95 text-white'
                  }`}
                >
                  {confirmLabel}
                </button>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};

import React, { Fragment, useRef } from 'react';
import { Dialog, DialogPanel, DialogTitle, Description } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, Trash2, HelpCircle, Loader2 } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { useSafeModalClose } from '../../hooks/useSafeModalClose';
import { backdropFade, modalPanel } from '../../lib/motionPresets';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  /** Backwards-compatible aliases */
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
  isDestructive?: boolean;
  isLoading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText,
  cancelText,
  confirmLabel,
  cancelLabel,
  variant,
  isDestructive = true,
  isLoading = false,
}) => {
  useScrollLock(isOpen);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const { safeClose, isSubmitting } = useSafeModalClose(onClose);

  const busy = isLoading || isSubmitting;
  const resolvedVariant: 'danger' | 'warning' | 'info' =
    variant ?? (isDestructive ? 'danger' : 'info');

  const resolvedConfirmText = confirmText ?? confirmLabel ?? 'Подтвердить';
  const resolvedCancelText = cancelText ?? cancelLabel ?? 'Отмена';

  const variantStyles = {
    danger: {
      iconBg: 'bg-rose-500/10 text-rose-500 border border-rose-500/20',
      icon: <Trash2 className="w-6 h-6 stroke-[1.75px]" />,
      confirmBtn:
        'bg-rose-500 hover:bg-rose-600 active:scale-95 text-white shadow-[0_4px_16px_rgba(244,63,94,0.28)] hover:shadow-[0_4px_20px_rgba(244,63,94,0.38)]',
    },
    warning: {
      iconBg: 'bg-amber-500/10 text-amber-500 border border-amber-500/20',
      icon: <AlertTriangle className="w-6 h-6 stroke-[1.75px]" />,
      confirmBtn:
        'bg-amber-500 hover:bg-amber-600 active:scale-95 text-white shadow-[0_4px_16px_rgba(245,158,11,0.28)] hover:shadow-[0_4px_20px_rgba(245,158,11,0.38)]',
    },
    info: {
      iconBg: 'bg-[var(--accent-color)]/10 text-[var(--accent-color)] border border-[var(--accent-color)]/20',
      icon: <HelpCircle className="w-6 h-6 stroke-[1.75px]" />,
      confirmBtn:
        'bg-[var(--accent-color)] hover:opacity-90 active:scale-95 text-white shadow-sm',
    },
  }[resolvedVariant];

  const handleClose = () => {
    if (!busy) {
      onClose();
    }
  };

  const handleConfirmClick = () => {
    if (busy) return;
    void safeClose(async () => {
      await onConfirm();
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          as="div"
          className="relative z-[600]"
          open={isOpen}
          onClose={handleClose}
          initialFocus={cancelButtonRef}
          static
        >
          {/* Backdrop (подложка с размытием и GPU-изоляцией) */}
          <motion.div
            {...backdropFade}
            className="fixed inset-0 bg-slate-900/35 dark:bg-black/75 backdrop-blur-sm pointer-events-auto transform-gpu will-change-[transform,opacity]"
            aria-hidden="true"
          />

          {/* Контейнер позиционирования: КАТЕГОРИЧЕСКИ БЕЗ overflow-y-auto */}
          <div className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
            <DialogPanel as={Fragment}>
              <motion.div
                data-modal-layer="true"
                role="dialog"
                aria-modal="true"
                {...modalPanel}
                className="w-full max-w-sm pointer-events-auto bg-[var(--surface-color)] rounded-t-[2rem] sm:rounded-[2rem] shadow-[0_24px_60px_rgba(0,0,0,0.16)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.75)] border-t sm:border border-[var(--border-color)] flex flex-col px-5 pt-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:p-6 isolate transform-gpu will-change-[transform,opacity] antialiased [backface-visibility:hidden]"
              >
                {/* Индикатор-ручка для мобильной нижней шторки */}
                <div className="w-10 h-1 bg-[var(--border-color)] rounded-full mx-auto mb-3.5 sm:hidden shrink-0" />

                {/* Бейдж иконки */}
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 self-center shrink-0 ${variantStyles.iconBg}`}
                >
                  {variantStyles.icon}
                </div>

                {/* Заголовок */}
                <DialogTitle
                  as="h3"
                  className="text-lg sm:text-[19px] font-bold text-[var(--text-color)] mb-1.5 tracking-tight leading-snug text-center"
                >
                  {title}
                </DialogTitle>

                {/* Описание */}
                {description && (
                  <Description
                    as="div"
                    className="text-xs sm:text-sm text-[var(--text-muted)] mb-5 leading-relaxed text-center break-words"
                  >
                    {description}
                  </Description>
                )}

                {/* Кнопки действий */}
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    ref={cancelButtonRef}
                    type="button"
                    onClick={handleClose}
                    disabled={busy}
                    className="w-full sm:w-auto sm:flex-1 h-[42px] min-h-[42px] shrink-0 px-3.5 rounded-xl bg-[var(--highlight-bg)] text-[var(--text-color)] font-semibold transition-colors border border-[var(--border-color)] hover:bg-[var(--border-color)] active:scale-95 text-sm flex items-center justify-center whitespace-nowrap cursor-pointer disabled:opacity-50 box-border"
                  >
                    {resolvedCancelText}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmClick}
                    disabled={busy}
                    className={`w-full sm:w-auto sm:flex-1 h-[42px] min-h-[42px] shrink-0 px-3.5 rounded-xl font-semibold transition-[opacity,transform,background-color] flex items-center justify-center gap-2 text-sm whitespace-nowrap cursor-pointer border-none disabled:opacity-50 box-border ${variantStyles.confirmBtn}`}
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Загрузка...</span>
                      </>
                    ) : (
                      resolvedConfirmText
                    )}
                  </button>
                </div>
              </motion.div>
            </DialogPanel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

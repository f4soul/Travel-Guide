import React, { Fragment } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { backdropFade, modalPanel } from '../../lib/motionPresets';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  footerContent?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
  showCloseButton?: boolean;
  showHandle?: boolean;
  initialFocus?: React.RefObject<HTMLElement | null>;
  preventBackdropClose?: boolean;
  className?: string;
  bodyClassName?: string;
  zIndex?: string;
  headerContent?: React.ReactNode;
  headerActions?: React.ReactNode;
  subtitleClassName?: string;
  onSubmit?: (e: React.FormEvent) => void;
  /** @deprecated Используйте обертку AnimateHeight для динамического содержимого */
  animateHeight?: boolean;
}

const maxWidthMap: Record<NonNullable<ModalProps['maxWidth']>, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
  '3xl': 'sm:max-w-3xl',
  '4xl': 'sm:max-w-4xl',
  '5xl': 'sm:max-w-5xl',
};

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  footerContent,
  maxWidth = 'xl',
  showCloseButton = true,
  showHandle = true,
  initialFocus,
  preventBackdropClose = false,
  className = '',
  bodyClassName = '',
  zIndex = 'z-[500]',
  headerContent,
  headerActions,
  subtitleClassName = '',
  onSubmit,
}) => {
  useScrollLock(isOpen);

  const handleDialogClose = () => {
    if (!preventBackdropClose) {
      onClose();
    }
  };

  const activeFooter = footer || footerContent;

  const content = (
    <>
      {/* Внутренний контейнер со скроллом контента (скролл строго внутри карточки, никогда на внешнем flex-контейнере) */}
      <div
        className={`flex-1 overflow-y-auto min-h-0 px-5 py-4 sm:px-6 sm:py-5 overscroll-contain [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] ${
          activeFooter ? '' : 'pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:pb-5'
        } ${bodyClassName}`}
      >
        {children}
      </div>

      {/* Нижний фиксированный блок действий с учетом безопасных зон iOS */}
      {activeFooter && (
        <div className="shrink-0 px-5 py-3.5 sm:px-6 sm:py-4 border-t border-[var(--border-color)] bg-[var(--highlight-bg)] flex items-center justify-end gap-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)] sm:pb-4 [&>*]:flex-1 sm:[&>*]:flex-none">
          {activeFooter}
        </div>
      )}
    </>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          as="div"
          className={`relative ${zIndex}`}
          open={isOpen}
          onClose={handleDialogClose}
          initialFocus={initialFocus as React.RefObject<HTMLElement> | undefined}
          static
        >
          {/* 1. Backdrop: подложка с мягким темным размытием и GPU-ускорением */}
          <motion.div
            {...backdropFade}
            className="fixed inset-0 bg-slate-900/35 dark:bg-black/70 backdrop-blur-sm pointer-events-auto transform-gpu will-change-[transform,opacity]"
            aria-hidden="true"
          />

          {/* 2. Внешний flex-контейнер позиционирования: КАТЕГОРИЧЕСКИ БЕЗ overflow-y-auto */}
          <div className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
            {/* 3. Монолитная панель: ровно ОДИН корневой motion.div */}
            <DialogPanel as={Fragment}>
              <motion.div
                data-modal-layer="true"
                role="dialog"
                aria-modal="true"
                {...modalPanel}
                className={`w-full ${maxWidthMap[maxWidth]} pointer-events-auto bg-[var(--surface-color)] rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl overflow-hidden border-t sm:border border-[var(--border-color)] flex flex-col h-auto max-h-[90dvh] sm:max-h-[88vh] relative isolate transform-gpu will-change-[transform,opacity] antialiased [backface-visibility:hidden] ${className}`}
              >
                {/* Индикатор-ручка для мобильной нижней шторки */}
                {showHandle && (
                  <div className="w-10 h-1 bg-[var(--border-color)] rounded-full mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0" />
                )}

                {/* Шапка модального окна */}
                {headerContent ? (
                  headerContent
                ) : title || icon || showCloseButton || headerActions ? (
                  <div className="px-4 py-3 sm:px-6 sm:py-4.5 border-b border-[var(--border-color)] flex items-center justify-between shrink-0 bg-inherit">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-2">
                      {icon && (
                        <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-[var(--highlight-bg)] border border-[var(--border-color)] flex items-center justify-center text-[var(--accent-color)] shrink-0 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-5 sm:[&>svg]:h-5">
                          {icon}
                        </div>
                      )}
                      <div className="min-w-0">
                        {title &&
                          (typeof title === 'string' ? (
                            <DialogTitle
                              as="h2"
                              className="text-base sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] truncate"
                            >
                              {title}
                            </DialogTitle>
                          ) : (
                            <div className="text-base sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)] truncate">
                              {title}
                            </div>
                          ))}
                        {subtitle && (
                          <p className={`text-[var(--text-muted)] text-[11px] sm:text-xs font-medium mt-0.5 leading-snug line-clamp-1 sm:line-clamp-2 ${subtitleClassName}`}>
                            {subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 -mr-2">
                      {headerActions}
                      {showCloseButton && (
                        <button
                          type="button"
                          onClick={handleDialogClose}
                          disabled={preventBackdropClose}
                          className="p-2 hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] rounded-xl transition-colors active:scale-90 cursor-pointer shrink-0 border-none bg-transparent disabled:opacity-40"
                          aria-label="Закрыть"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* Форма или контейнер со скроллом */}
                {onSubmit ? (
                  <form onSubmit={onSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    {content}
                  </form>
                ) : (
                  content
                )}
              </motion.div>
            </DialogPanel>
          </div>
        </Dialog>
      )}
    </AnimatePresence>
  );
};

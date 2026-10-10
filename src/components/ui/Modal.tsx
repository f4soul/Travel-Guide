import React from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  footerContent?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  showCloseButton?: boolean;
  showHandle?: boolean;
  initialFocus?: React.RefObject<HTMLElement | null>;
  preventBackdropClose?: boolean;
  className?: string;
  bodyClassName?: string;
  zIndex?: string;
  headerContent?: React.ReactNode;
  onSubmit?: (e: React.FormEvent) => void;
  animateHeight?: boolean;
}

const maxWidthMap: Record<NonNullable<ModalProps['maxWidth']>, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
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
  onSubmit,
  animateHeight = false,
}) => {
  useScrollLock(isOpen);

  const handleDialogClose = () => {
    if (!preventBackdropClose) {
      onClose();
    }
  };

  const activeFooter = footer || footerContent;
  const childLayout = animateHeight ? ('position' as const) : undefined;

  const content = (
    <>
      {/* Scrollable Fields Area */}
      <motion.div
        layout={childLayout}
        className={`p-6 sm:p-8 overflow-y-auto min-h-0 flex-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] ${
          activeFooter ? '' : 'pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:pb-8'
        } ${bodyClassName}`}
      >
        {children}
      </motion.div>

      {/* Fixed Footer Bar with iOS Safe Area Padding and responsive mobile button placement */}
      {activeFooter && (
        <motion.div
          layout={childLayout}
          className="shrink-0 px-5 py-3.5 sm:px-8 sm:py-5 bg-[var(--highlight-bg)] border-t border-[var(--border-color)] flex items-center justify-end gap-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] sm:pb-5 [&>*]:flex-1 sm:[&>*]:flex-none"
        >
          {activeFooter}
        </motion.div>
      )}
    </>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <Dialog
          as="div"
          className={`relative ${zIndex}`}
          open={true}
          onClose={handleDialogClose}
          initialFocus={initialFocus as React.RefObject<HTMLElement> | undefined}
          static
        >
          {/* Backdrop (Матовая подложка с эффектом матового стекла) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-slate-900/30 dark:bg-black/60 backdrop-blur-sm pointer-events-auto"
            aria-hidden="true"
          />

          {/* Positioning Container: Bottom Sheet на мобилках (< sm), Center на десктопе (sm+) */}
          <div className="fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none z-10">
            <DialogPanel as="div" className="w-full flex justify-center pointer-events-none">
              <motion.div
                data-modal-layer="true"
                role="dialog"
                aria-modal="true"
                layout={animateHeight}
                initial={{ opacity: 0, y: 48 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 36, transition: { duration: 0.16, ease: "easeIn" } }}
                transition={{ 
                  type: 'spring', 
                  damping: 28, 
                  stiffness: 350,
                  mass: 0.8
                }}
                className={`pointer-events-auto w-full ${maxWidthMap[maxWidth]} bg-[var(--surface-color)] border-t sm:border border-[var(--border-color)] rounded-t-[32px] sm:rounded-[32px] shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden isolate subpixel-antialiased [backface-visibility:hidden] ${className}`}
              >
                {/* Pull-bar drag indicator для мобильной шторки */}
                {showHandle && (
                  <motion.div layout={childLayout} className="w-10 h-1 bg-[var(--border-color)] rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
                )}

                {/* Fixed Header */}
                {headerContent ? (
                  headerContent
                ) : (title || icon || showCloseButton) ? (
                  <motion.div layout={childLayout} className="flex items-center justify-between px-6 py-4 sm:px-8 sm:py-5 border-b border-[var(--border-color)] shrink-0 bg-inherit">
                    <div className="flex items-center gap-3 min-w-0 pr-2">
                      {icon && (
                        <div className="w-10 h-10 rounded-2xl bg-[var(--highlight-bg)] text-[var(--accent-color)] flex items-center justify-center shrink-0 border border-[var(--border-color)]">
                          {icon}
                        </div>
                      )}
                      <div className="min-w-0">
                        {title && (
                          typeof title === 'string' ? (
                            <DialogTitle as="h2" className="text-lg sm:text-xl font-bold text-[var(--text-color)] truncate">
                              {title}
                            </DialogTitle>
                          ) : (
                            <div className="text-lg sm:text-xl font-bold text-[var(--text-color)] truncate">
                              {title}
                            </div>
                          )
                        )}
                        {subtitle && (
                          <p className="text-xs sm:text-sm text-[var(--text-muted)] truncate mt-0.5">
                            {subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    {showCloseButton && (
                      <button
                        type="button"
                        onClick={onClose}
                        disabled={preventBackdropClose}
                        className="p-2 -mr-2 text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] rounded-xl transition-colors border-none bg-transparent cursor-pointer shrink-0 disabled:opacity-40"
                        aria-label="Закрыть"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    )}
                  </motion.div>
                ) : null}

                {/* Form or Container */}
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

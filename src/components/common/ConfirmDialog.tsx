import React, { useRef } from 'react';
import { Modal } from '../ui/Modal';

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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="sm"
      zIndex="z-[600]"
      showCloseButton={false}
      showHandle={false}
      preventBackdropClose={isLoading}
      initialFocus={cancelBtnRef}
    >
      {description && (
        <p className="text-sm text-[var(--text-muted)] mb-6 leading-relaxed break-words">
          {description}
        </p>
      )}
      <div className="flex gap-3 justify-end">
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
    </Modal>
  );
};

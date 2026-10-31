import { useState, useCallback, useRef, useEffect } from 'react';

/**
 * Хук безопасного закрытия модальных окон и диалогов подтверждения.
 * Предотвращает случайное закрытие диалога во время выполнения асинхронного запроса
 * к базе данных или API и исключает рассинхронизацию анимации закрытия.
 */
export function useSafeModalClose(onClose: () => void) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const safeClose = useCallback(
    async (action?: () => Promise<void> | void) => {
      if (isSubmitting) return;

      if (action) {
        try {
          setIsSubmitting(true);
          await action();
          if (isMountedRef.current) {
            onClose();
          }
        } catch (error) {
          console.error('Modal action error:', error);
        } finally {
          if (isMountedRef.current) {
            setIsSubmitting(false);
          }
        }
      } else {
        onClose();
      }
    },
    [isSubmitting, onClose]
  );

  return { safeClose, isSubmitting };
}

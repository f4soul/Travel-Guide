import { useState, useEffect, useRef, useCallback } from 'react';

export interface UseReadingProgressReturn {
  percent: number;
  savedPercent: number;
  canResume: boolean;
  resume: () => void;
}

/**
 * Хук отслеживания прогресса чтения путеводителя.
 * - Привязывается к текущей поездке (tripCode) и сохраняет прогресс в localStorage: reading_pos_${tripCode}.
 * - Слушает скролл окна (passive) с RAF-троттлингом и ResizeObserver.
 * - Игнорирует временные сбросы scrollY при открытии мобильных шторок (класс mobile-modal-open).
 * - Сохранение с debounce 1000 мс (записывается только позиция спокойного чтения, а не прокрутка).
 * - Проценты < 5 не сохраняются (вводная карточка/шапка), а при завершении (>= 95%) сохранённая позиция очищается.
 * - Предоставляет стабильную функцию resume() для плавного скролла к сохранённой позиции.
 */
export function useReadingProgress(tripCode: string | null): UseReadingProgressReturn {
  const [percent, setPercent] = useState<number>(0);
  const [savedPercent, setSavedPercent] = useState<number>(0);
  const [hasResumed, setHasResumed] = useState<boolean>(false);

  const savedPercentRef = useRef<number>(0);
  const isCompletedRef = useRef<boolean>(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Считывание сохранённого прогресса при смене tripCode
  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    isCompletedRef.current = false;

    if (!tripCode) {
      setSavedPercent(0);
      savedPercentRef.current = 0;
      setHasResumed(false);
      return;
    }

    const key = `reading_pos_${tripCode}`;
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed) && parsed >= 5 && parsed <= 94) {
          setSavedPercent(parsed);
          savedPercentRef.current = parsed;
        } else {
          setSavedPercent(0);
          savedPercentRef.current = 0;
        }
      } else {
        setSavedPercent(0);
        savedPercentRef.current = 0;
      }
    } catch {
      setSavedPercent(0);
      savedPercentRef.current = 0;
    }

    setHasResumed(false);
  }, [tripCode]);

  // Отслеживание скролла окна с RAF-троттлингом и ResizeObserver
  useEffect(() => {
    let rafId: number | null = null;

    const calculateProgress = () => {
      // 1. Игнорируем временный сброс scrollY в 0 при открытии мобильных шторок
      if (typeof document !== 'undefined' && document.body.classList.contains('mobile-modal-open')) {
        rafId = null;
        return;
      }

      const docHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      );
      const innerHeight = window.innerHeight || document.documentElement.clientHeight || 0;
      const maxScroll = docHeight - innerHeight;
      const scrollY = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

      // Если контент еще не развернут в DOM, не перезаписываем сохранённую позицию
      if (maxScroll <= 0) {
        rafId = null;
        return;
      }

      const rawPercent = (scrollY / maxScroll) * 100;
      const clamped = Math.min(100, Math.max(0, rawPercent));
      const rounded = Math.round(clamped);

      setPercent(rounded);

      // Сброс флага перехода при возврате к началу (< 5%)
      if (rounded < 5) {
        setHasResumed(false);
      }

      // Управление сохранением прогресса с чистым debounce (1000 мс)
      if (tripCode) {
        const key = `reading_pos_${tripCode}`;

        // При любом скролле сбрасываем предыдущий запланированный таймер сохранения,
        // чтобы не сохранять промежуточные значения при прокрутке
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }

        if (rounded >= 95) {
          // Путеводитель прочитан до конца: очищаем сохранённую позицию и фиксируем завершение
          isCompletedRef.current = true;
          try {
            localStorage.removeItem(key);
            savedPercentRef.current = 0;
            setSavedPercent(0);
          } catch {
            // Игнорируем
          }
        } else if (rounded < 5) {
          // Читатель вернулся в шапку: сбрасываем флаг завершения для повторного чтения,
          // но не сохраняем позицию 0..4%
          if (rounded === 0) {
            isCompletedRef.current = false;
          }
        } else if (!isCompletedRef.current) {
          // Диапазон 5%..94%: сохраняем только если пользователь остановился и читает >= 1 сек
          timeoutRef.current = setTimeout(() => {
            if (isCompletedRef.current) return;
            try {
              localStorage.setItem(key, String(rounded));
              savedPercentRef.current = rounded;
              setSavedPercent(rounded);
            } catch {
              // Игнорируем квоты localStorage
            }
          }, 1000);
        }
      }

      rafId = null;
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(calculateProgress);
      }
    };

    // Первичный расчет
    calculateProgress();

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    window.addEventListener('orientationchange', handleScroll);

    // Отслеживание динамического изменения высоты документа (загрузка Markdown/картинок)
    const resizeObserver = new ResizeObserver(() => handleScroll());
    if (document.documentElement) {
      resizeObserver.observe(document.documentElement);
    }

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      window.removeEventListener('orientationchange', handleScroll);
      resizeObserver.disconnect();
    };
  }, [tripCode]);

  // Плавный скролл к сохранённой позиции (стабильный колбэк без лишних пересозданий)
  const resume = useCallback(() => {
    const target = savedPercentRef.current;
    if (target < 5) return;

    const docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight
    );
    const innerHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const maxScroll = docHeight - innerHeight;

    if (maxScroll > 0) {
      const top = Math.round((target / 100) * maxScroll);
      window.scrollTo({
        top,
        behavior: 'smooth',
      });
    }

    setHasResumed(true);
  }, []);

  const canResume = savedPercent >= 5 && !hasResumed && percent < savedPercent - 2;

  return {
    percent,
    savedPercent,
    canResume,
    resume,
  };
}

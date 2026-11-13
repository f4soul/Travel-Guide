import { useState, useEffect, useRef, useCallback } from 'react';
import { getEffectiveScrollMetrics } from './useScrollLock';
import { useAppStore } from '../store/useAppStore';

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
 * - Корректно читает метрики скролла при блокировке body (useScrollLock / mobile-modal-open).
 * - Сохранение с debounce 200 мс + мгновенный flush по pointerdown / scroll-lock / смене путеводителя.
 * - Проценты < 5 не сохраняются (вводная карточка/шапка), а при завершении (>= 95%) сохранённая позиция очищается.
 * - Предоставляет стабильную функцию resume() для плавного скролла к сохранённой позиции.
 */
function readSavedProgressSync(tripCode: string | null): number {
  if (!tripCode || typeof window === 'undefined') return 0;
  try {
    const stored = localStorage.getItem(`reading_pos_${tripCode}`);
    if (!stored) return 0;
    const parsed = parseInt(stored, 10);
    return !isNaN(parsed) && parsed >= 5 && parsed <= 94 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function useReadingProgress(tripCode: string | null): UseReadingProgressReturn {
  const readingFontSize = useAppStore((s) => s.readingFontSize);
  const [prevTripCode, setPrevTripCode] = useState<string | null>(tripCode);
  const [percent, setPercent] = useState<number>(0);
  const [savedPercent, setSavedPercent] = useState<number>(() => readSavedProgressSync(tripCode));
  const [hasResumed, setHasResumed] = useState<boolean>(false);

  const savedPercentRef = useRef<number>(savedPercent);
  savedPercentRef.current = savedPercent;
  const pendingSavePercentRef = useRef<number | null>(null);
  const isCompletedRef = useRef<boolean>(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Синхронное обновление при смене tripCode в том же кадре рендера (Zero-Lag Frame 1):
  // исключает дорисовывание кнопки «Продолжить с N% →» и скачок высоты TripHero во 2-м кадре
  if (tripCode !== prevTripCode) {
    setPrevTripCode(tripCode);
    const nextSaved = readSavedProgressSync(tripCode);
    setPercent(0);
    setSavedPercent(nextSaved);
    setHasResumed(false);
  }

  // Очистка отложенных таймеров сохранения при смене tripCode
  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    pendingSavePercentRef.current = null;
    isCompletedRef.current = false;
  }, [tripCode]);

  // Отслеживание скролла окна с RAF-троттлингом и ResizeObserver
  useEffect(() => {
    let rafId: number | null = null;

    const persistPercent = (val: number) => {
      if (!tripCode || isCompletedRef.current || val < 5 || val > 94) return;
      const key = `reading_pos_${tripCode}`;
      try {
        localStorage.setItem(key, String(val));
        savedPercentRef.current = val;
        setSavedPercent(val);
      } catch {
        // Игнорируем квоты localStorage
      }
    };

    const flushPendingSave = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (pendingSavePercentRef.current !== null) {
        const toSave = pendingSavePercentRef.current;
        pendingSavePercentRef.current = null;
        persistPercent(toSave);
      }
    };

    const calculateProgress = () => {
      rafId = null;

      const { scrollTop, maxScroll, fraction } = getEffectiveScrollMetrics();

      // Если контент еще не развернут в DOM, не перезаписываем сохранённую позицию
      if (maxScroll <= 0) {
        if (scrollTop <= 0) {
          setPercent(0);
        }
        return;
      }

      const rounded = Math.round(fraction * 100);
      setPercent(rounded);

      // Сброс флага перехода при возврате к началу (< 5%)
      if (rounded < 5) {
        setHasResumed(false);
      }

      if (tripCode) {
        const key = `reading_pos_${tripCode}`;

        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }

        if (rounded >= 95) {
          // Путеводитель прочитан до конца: очищаем сохранённую позицию и фиксируем завершение
          isCompletedRef.current = true;
          pendingSavePercentRef.current = null;
          try {
            localStorage.removeItem(key);
            savedPercentRef.current = 0;
            setSavedPercent(0);
          } catch {
            // Игнорируем
          }
        } else if (rounded < 5) {
          // Читатель вернулся в шапку: отменяем отложенное сохранение промежуточных кадров
          // при плавном скролле наверх, чтобы не затереть сохранённую позицию
          pendingSavePercentRef.current = null;
          if (rounded === 0) {
            isCompletedRef.current = false;
          }
        } else if (!isCompletedRef.current) {
          pendingSavePercentRef.current = rounded;
          timeoutRef.current = setTimeout(() => {
            timeoutRef.current = null;
            if (pendingSavePercentRef.current !== null) {
              const val = pendingSavePercentRef.current;
              pendingSavePercentRef.current = null;
              persistPercent(val);
            }
          }, 200);
        }
      }
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(calculateProgress);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };

    // Первичный расчет
    calculateProgress();

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    window.addEventListener('orientationchange', handleScroll, { passive: true });
    window.addEventListener('nomadic:scroll-unlocked', handleScroll);
    window.addEventListener('nomadic:scroll-locked', flushPendingSave);
    window.addEventListener('pointerdown', flushPendingSave, { passive: true });
    window.addEventListener('pagehide', flushPendingSave);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Отслеживание динамического изменения высоты документа (загрузка Markdown/картинок/шрифтов)
    const resizeObserver = new ResizeObserver(() => handleScroll());
    if (document.documentElement) {
      resizeObserver.observe(document.documentElement);
    }
    if (document.body) {
      resizeObserver.observe(document.body);
    }
    const markdownEl = document.querySelector('.markdown-body');
    if (markdownEl) {
      resizeObserver.observe(markdownEl);
    }

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      flushPendingSave();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      window.removeEventListener('orientationchange', handleScroll);
      window.removeEventListener('nomadic:scroll-unlocked', handleScroll);
      window.removeEventListener('nomadic:scroll-locked', flushPendingSave);
      window.removeEventListener('pointerdown', flushPendingSave);
      window.removeEventListener('pagehide', flushPendingSave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();
    };
  }, [tripCode, readingFontSize]);

  // Плавный скролл к сохранённой позиции (стабильный колбэк без лишних пересозданий)
  const resume = useCallback(() => {
    const target = savedPercentRef.current;
    if (target < 5) return;

    const { maxScroll } = getEffectiveScrollMetrics();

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

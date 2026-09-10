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
 * - Слушает скролл окна (passive) с RAF-троттлингом.
 * - Запись в localStorage не чаще одного раза в 800 мс.
 * - Проценты < 3 и > 97 не сохраняются.
 * - Предоставляет функцию resume() для плавного скролла к сохранённой позиции.
 */
export function useReadingProgress(tripCode: string | null): UseReadingProgressReturn {
  const [percent, setPercent] = useState<number>(0);
  const [savedPercent, setSavedPercent] = useState<number>(0);
  const [hasResumed, setHasResumed] = useState<boolean>(false);

  const savedPercentRef = useRef<number>(0);
  const lastSavedTimeRef = useRef<number>(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Считывание сохранённого прогресса при смене tripCode
  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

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
        if (!isNaN(parsed) && parsed >= 3 && parsed <= 97) {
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

  // Отслеживание скролла окна с RAF-троттлингом
  useEffect(() => {
    let rafId: number | null = null;

    const calculateProgress = () => {
      const docHeight = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      );
      const innerHeight = window.innerHeight || document.documentElement.clientHeight || 0;
      const maxScroll = docHeight - innerHeight;
      const scrollY = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

      const rawPercent = maxScroll > 0 ? (scrollY / maxScroll) * 100 : 0;
      const clamped = Math.min(100, Math.max(0, rawPercent));
      const rounded = Math.round(clamped);

      setPercent(rounded);

      // Сохранение в localStorage с троттлингом 800 мс (только для 3%..97%)
      if (tripCode && rounded >= 3 && rounded <= 97) {
        const key = `reading_pos_${tripCode}`;
        const now = Date.now();
        const timeSinceLast = now - lastSavedTimeRef.current;

        if (timeSinceLast >= 800) {
          lastSavedTimeRef.current = now;
          try {
            localStorage.setItem(key, String(rounded));
          } catch {
            // Игнорируем возможные ошибки квоты localStorage
          }
        } else {
          if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
          }
          timeoutRef.current = setTimeout(() => {
            lastSavedTimeRef.current = Date.now();
            try {
              localStorage.setItem(key, String(rounded));
            } catch {
              // Игнорируем
            }
          }, 800 - timeSinceLast);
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

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [tripCode]);

  // Плавный скролл к сохранённой позиции
  const resume = useCallback(() => {
    const target = savedPercentRef.current > 0 ? savedPercentRef.current : percent;
    if (target < 3) return;

    const docHeight = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight
    );
    const innerHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const maxScroll = docHeight - innerHeight;

    if (maxScroll > 0) {
      const top = (target / 100) * maxScroll;
      window.scrollTo({
        top,
        behavior: 'smooth',
      });
    }

    setHasResumed(true);
  }, [percent]);

  const canResume = savedPercent >= 3 && !hasResumed;

  return {
    percent,
    savedPercent,
    canResume,
    resume,
  };
}

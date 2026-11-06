import { useEffect, useRef } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useUiStore } from '../../store/useUiStore';
import { getEffectiveScrollMetrics } from '../../hooks/useScrollLock';

export const ReadingProgress = () => {
  const barRef = useRef<HTMLDivElement>(null);
  const tripCode = useAppStore((s) => s.tripCode);
  const readingFontSize = useAppStore((s) => s.readingFontSize);
  const headers = useUiStore((s) => s.headers);

  // Мгновенный сброс полосы при смене активного путеводителя
  useEffect(() => {
    if (barRef.current) {
      barRef.current.style.transform = 'scaleX(0)';
    }
  }, [tripCode]);

  useEffect(() => {
    let rafId: number | null = null;

    const updateBar = () => {
      rafId = null;
      const bar = barRef.current;
      if (!bar) return;
      if (useUiStore.getState().isMobileScrubbing) return;
      const { fraction } = getEffectiveScrollMetrics();
      bar.style.transform = `scaleX(${fraction})`;
    };

    const scheduleUpdate = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateBar);
      }
    };

    const handleScrubProgress = (e: Event) => {
      const bar = barRef.current;
      if (!bar) return;
      const detail = (e as CustomEvent<{ fraction?: number }>).detail;
      if (typeof detail?.fraction === 'number') {
        const clamped = Math.min(1, Math.max(0, detail.fraction));
        bar.style.transform = `scaleX(${clamped})`;
      }
    };

    const handleNavigated = (e: Event) => {
      const bar = barRef.current;
      if (!bar) return;
      const detail = (e as CustomEvent<{ targetY?: number }>).detail;
      const { maxScroll } = getEffectiveScrollMetrics();
      if (typeof detail?.targetY === 'number' && maxScroll > 0) {
        const fraction = Math.min(1, Math.max(0, detail.targetY / maxScroll));
        bar.style.transform = `scaleX(${fraction})`;
      } else {
        scheduleUpdate();
      }
    };

    updateBar();

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('scrollend', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('orientationchange', scheduleUpdate, { passive: true });
    window.addEventListener('nomadic:scroll-unlocked', scheduleUpdate);
    window.addEventListener('nomadic:navigated-to-section', handleNavigated);
    window.addEventListener('nomadic:scrub-progress', handleScrubProgress);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleUpdate);
      if (document.documentElement) ro.observe(document.documentElement);
      if (document.body) ro.observe(document.body);
      const markdownEl = document.querySelector('.markdown-body');
      if (markdownEl) ro.observe(markdownEl);
    }

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('scrollend', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      window.removeEventListener('nomadic:scroll-unlocked', scheduleUpdate);
      window.removeEventListener('nomadic:navigated-to-section', handleNavigated);
      window.removeEventListener('nomadic:scrub-progress', handleScrubProgress);
      if (ro) ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [tripCode, readingFontSize, headers]);

  return (
    <div className="reading-progress">
      <div
        ref={barRef}
        className="reading-progress-bar"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
};


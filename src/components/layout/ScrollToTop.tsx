import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { vibrate } from '../../lib/haptics';

export const ScrollToTop = () => {
  const [isVisible, setIsVisible] = useState(false);
  const isDesktop = useIsDesktop();
  const minimapRightOffset = useUiStore((s) => s.minimapRightOffset);
  const isMobileScrubbing = useUiStore((s) => s.isMobileScrubbing);
  const isFloatingOpen = Boolean(useUiStore((s) => s.floatingSection));

  useEffect(() => {
    let rafId: number | null = null;

    const updateVisibility = () => {
      rafId = null;
      if (typeof document !== 'undefined' && document.body.classList.contains('mobile-modal-open')) {
        return;
      }
      setIsVisible(window.scrollY > 400);
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(updateVisibility);
    };

    updateVisibility();
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  const scrollToTop = () => {
    vibrate(8);
    useUiStore.getState().setFloatingSection(null);
    const startY = window.scrollY;
    if (startY === 0) return;

    const startTime = performance.now();
    const duration = 500; // ms

    const animateScroll = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out: 1 - (1 - progress)^3
      const easedProgress = 1 - Math.pow(1 - progress, 3);

      if (progress < 1) {
        window.scrollTo(0, startY * (1 - easedProgress));
        requestAnimationFrame(animateScroll);
      } else {
        window.scrollTo(0, 0);
      }
    };

    requestAnimationFrame(animateScroll);
  };

  const desktopButtonRight = Math.max(10, minimapRightOffset - 14);
  const effectiveVisible = isVisible && !isMobileScrubbing;

  return (
    <div
      style={isDesktop ? { right: `${desktopButtonRight}px` } : undefined}
      className={`fixed z-[80] flex items-center justify-center
        left-1/2 -translate-x-1/2 bottom-[calc(82px+env(safe-area-inset-bottom,0px))]
        md:left-auto md:translate-x-0 md:bottom-6
        transition-[opacity,transform,visibility] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]
        ${!effectiveVisible
          ? 'opacity-0 invisible pointer-events-none translate-y-2'
          : !isDesktop && isFloatingOpen
          ? 'opacity-100 visible pointer-events-auto -translate-y-[95px]'
          : 'opacity-100 visible pointer-events-auto translate-y-0'}`}
    >
      <button
        type="button"
        onClick={scrollToTop}
        className="group h-8 px-3.5 md:w-10 md:h-10 md:px-0 flex items-center justify-center gap-1.5 rounded-full md:rounded-xl bg-[var(--surface-color)]/95 backdrop-blur-md border border-[var(--border-color)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-color)] text-[var(--text-color)] shadow-md hover:shadow-lg transition-[background-color,border-color,box-shadow,color,transform] duration-150 ease-out cursor-pointer active:scale-95 shrink-0 select-none"
        title="Наверх"
        aria-label="Наверх"
      >
        <ArrowUp className="w-3.5 h-3.5 md:w-4 md:h-4 text-[var(--accent-color)] md:text-[var(--text-muted)] md:group-hover:text-[var(--accent-color)] stroke-[2.2] transition-colors shrink-0" />
        <span className="text-xs font-semibold tracking-tight md:hidden">Наверх</span>
      </button>
    </div>
  );
};


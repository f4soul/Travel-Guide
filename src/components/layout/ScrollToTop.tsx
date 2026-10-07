import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';

export const ScrollToTop = () => {
  const [isVisible, setIsVisible] = useState(false);
  const isDesktop = useIsDesktop();
  const minimapRightOffset = useUiStore((s) => s.minimapRightOffset);

  useEffect(() => {
    const toggleVisibility = () => {
      if (window.scrollY > 300) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    window.addEventListener('scroll', toggleVisibility, { passive: true });
    toggleVisibility();
    
    return () => {
      window.removeEventListener('scroll', toggleVisibility);
    };
  }, []);

  const scrollToTop = () => {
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

  // Minimap track is 12px wide; button is 40px wide.
  // Minimap center from window right = minimapRightOffset + 6.
  // Button center from window right = buttonRight + 20.
  // To concentric align: buttonRight = minimapRightOffset + 6 - 20 = minimapRightOffset - 14.
  const desktopButtonRight = Math.max(10, minimapRightOffset - 14);

  return (
    <button
      onClick={scrollToTop}
      style={isDesktop ? { right: `${desktopButtonRight}px` } : undefined}
      className={`fixed z-[80] flex items-center justify-center rounded-full bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] shadow-[0_4px_16px_rgba(0,0,0,0.18)] transition-[opacity,transform,background-color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer hover:-translate-y-[2px] active:scale-95
        w-[40px] h-[40px]
        bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom,0px)+24px)] right-5
        md:bottom-6
        ${isVisible ? 'opacity-80 hover:opacity-100 visible' : 'opacity-0 invisible'}`}
      title="Наверх"
      aria-label="Наверх"
    >
      <ArrowUp className="w-[18px] h-[18px]" />
    </button>
  );
};



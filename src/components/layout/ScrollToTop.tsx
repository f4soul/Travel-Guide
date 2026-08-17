import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useUiStore } from '../../store/useUiStore';
import { useIsDesktop } from '../../hooks/useIsDesktop';

export const ScrollToTop = () => {
  const [isVisible, setIsVisible] = useState(false);
  const isDesktop = useIsDesktop();
  const { minimapRightOffset } = useUiStore();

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

  // Center button between text content (with padding) and minimap.
  // minimapRightOffset is distance to minimap's right edge. 
  // + 26px perfectly centers the 44px button in the ~72px space between text and minimap.
  const rightPos = isDesktop ? minimapRightOffset + 26 : 24;

  return (
    <button
      onClick={scrollToTop}
      style={isDesktop ? { right: `${rightPos}px` } : undefined}
      className={`fixed z-[80] flex items-center justify-center w-[44px] h-[44px] rounded-full bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] shadow-[0_4px_12px_rgba(0,0,0,0.1)] transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer hover:-translate-y-[2px]
        bottom-[calc(var(--bottom-nav-height)_+_env(safe-area-inset-bottom,_0px)+32px)]
        md:bottom-8 right-6
        ${isVisible ? 'opacity-50 hover:opacity-100 visible' : 'opacity-0 invisible'}`}
      aria-label="Наверх"
    >
      <ArrowUp className="w-5 h-5" />
    </button>
  );
};



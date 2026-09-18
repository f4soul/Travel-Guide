import { useState, useEffect } from 'react';

export interface ScrollProgressData {
  scrollProgress: number; // 0 to 100
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export const useScrollProgress = (): ScrollProgressData => {
  const [data, setData] = useState<ScrollProgressData>({
    scrollProgress: 0,
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
  });

  useEffect(() => {
    let rafId: number | null = null;

    const updateScrollProgress = () => {
      // Avoid resetting progress during mobile body lock when scrollY temporarily becomes 0
      if (typeof document !== 'undefined' && document.body.classList.contains('mobile-modal-open')) {
        rafId = null;
        return;
      }

      const scrollTop = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
      const scrollHeight = document.documentElement.scrollHeight || document.body.scrollHeight || 0;
      const clientHeight = window.innerHeight || document.documentElement.clientHeight || 0;

      const maxScroll = scrollHeight - clientHeight;
      const progress = maxScroll > 0 ? Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100)) : 0;

      setData({
        scrollProgress: progress,
        scrollTop,
        scrollHeight,
        clientHeight,
      });
      rafId = null;
    };

    const handleScrollOrResize = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateScrollProgress);
      }
    };

    // Initial measurement
    updateScrollProgress();

    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('orientationchange', handleScrollOrResize);

    const resizeObserver = new ResizeObserver(() => handleScrollOrResize());
    resizeObserver.observe(document.documentElement);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('orientationchange', handleScrollOrResize);
      resizeObserver.disconnect();
    };
  }, []);

  return data;
};

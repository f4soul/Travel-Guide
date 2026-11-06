import { useEffect, useRef } from 'react';

export const ReadingProgress = () => {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId: number | null = null;
    let cachedMaxScroll = 0;

    const updateMaxScroll = () => {
      cachedMaxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
    };

    const updateBar = () => {
      rafId = null;
      const bar = barRef.current;
      if (!bar) return;
      if (cachedMaxScroll <= 0) {
        updateMaxScroll();
      }
      const scrollTop = window.scrollY;
      const ratio =
        cachedMaxScroll > 0
          ? Math.min(1, Math.max(0, scrollTop / cachedMaxScroll))
          : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };

    const scheduleUpdate = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateBar);
      }
    };

    const handleResize = () => {
      updateMaxScroll();
      scheduleUpdate();
    };

    updateMaxScroll();
    updateBar();

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    const markdownEl = document.querySelector('.markdown-body');
    let ro: ResizeObserver | null = null;
    if (markdownEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(markdownEl);
    }

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', handleResize);
      if (ro) ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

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

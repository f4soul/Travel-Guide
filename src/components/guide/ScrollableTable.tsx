import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { vibrate } from '../../lib/haptics';

export const ScrollableTable = ({ children }: { children: React.ReactNode }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const updateScrollState = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setIsOverflowing(maxScroll > 4);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollState();
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    return () => ro.disconnect();
  }, []);

  const scrollByStep = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    vibrate(8);
    el.scrollBy({
      left: dir * Math.max(160, Math.round(el.clientWidth * 0.65)),
      behavior: 'smooth',
    });
  };

  return (
    <div className="my-5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-color)] overflow-hidden shadow-2xs">
      {isOverflowing && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[var(--highlight-bg)]/55 border-b border-[var(--border-color)]/80 text-[11px] font-medium text-[var(--text-muted)] select-none">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent-color)] shrink-0" />
            <span className="truncate">Листайте таблицу вбок</span>
          </span>
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canScrollLeft}
              onClick={() => scrollByStep(-1)}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] disabled:opacity-35 hover:border-[var(--accent-color)]/50 active:scale-95 transition-all cursor-pointer disabled:cursor-default p-0"
              aria-label="Прокрутить таблицу влево"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canScrollRight}
              onClick={() => scrollByStep(1)}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-[var(--surface-color)] border border-[var(--border-color)] text-[var(--text-color)] disabled:opacity-35 hover:border-[var(--accent-color)]/50 active:scale-95 transition-all cursor-pointer disabled:cursor-default p-0"
              aria-label="Прокрутить таблицу вправо"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={updateScrollState}
          className="table-scroll-container"
        >
          <table>{children}</table>
        </div>

        {/* Плавные боковые тени-индикаторы продолжения колонок */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[var(--surface-color)] to-transparent transition-opacity duration-200 ${
            canScrollLeft ? 'opacity-95' : 'opacity-0'
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--surface-color)] via-[var(--surface-color)]/70 to-transparent transition-opacity duration-200 ${
            canScrollRight ? 'opacity-95' : 'opacity-0'
          }`}
        />
      </div>
    </div>
  );
};

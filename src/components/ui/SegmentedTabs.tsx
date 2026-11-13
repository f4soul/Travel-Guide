import { useRef, useState, useLayoutEffect, useEffect, useCallback, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { segmentedSpring } from '../../lib/motionPresets';

interface SegmentedTabsProps<T extends string> {
  /** label может быть ReactNode (например, счётчик в отдельном спане) */
  options: { value: T; label: ReactNode; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  buttonClassName?: string;
  size?: 'md' | 'sm' | 'xs';
  fullWidth?: boolean;
}

interface IndicatorPos {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  className = '',
  buttonClassName = '',
  size = 'md',
  fullWidth = true,
}: SegmentedTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const isSm = size === 'sm';
  const isXs = size === 'xs';

  const [indicator, setIndicator] = useState<IndicatorPos | null>(null);
  const shouldAnimateIndicatorRef = useRef(false);

  const activeIndex = options.findIndex((opt) => opt.value === value);

  // Измеряем геометрию активного таба строго относительно родительского трека (offsetLeft/offsetTop),
  // с bail-out проверкой, чтобы исключить лишние ре-рендеры.
  const updateIndicator = useCallback(() => {
    const activeBtn = buttonRefs.current[activeIndex];
    if (activeBtn && containerRef.current) {
      const next: IndicatorPos = {
        left: activeBtn.offsetLeft,
        top: activeBtn.offsetTop,
        width: activeBtn.offsetWidth,
        height: activeBtn.offsetHeight,
      };
      setIndicator((prev) => {
        if (
          prev &&
          prev.left === next.left &&
          prev.top === next.top &&
          prev.width === next.width &&
          prev.height === next.height
        ) {
          return prev;
        }
        if (prev !== null) {
          shouldAnimateIndicatorRef.current = true;
        }
        return next;
      });
    }
  }, [activeIndex]);

  useLayoutEffect(() => {
    updateIndicator();
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    updateIndicator();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        updateIndicator();
      });
      ro.observe(container);
      buttonRefs.current.forEach((btn) => {
        if (btn) ro.observe(btn);
      });
      return () => ro.disconnect();
    }

    const onResize = () => updateIndicator();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [updateIndicator, options.length]);

  return (
    <div
      ref={containerRef}
      className={`bg-[var(--highlight-bg)] ${
        isXs ? 'p-0.5 rounded-lg' : isSm ? 'p-1 rounded-xl' : 'p-1 rounded-xl h-[42px] box-border'
      } relative isolate select-none items-stretch ${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } ${className}`}
    >
      {/* Скользящая фоновая пилюля: позиционируется строго от top-0 left-0 контейнера с симметричным отступом */}
      {indicator && (
        <motion.div
          className={`absolute top-0 left-0 bg-[var(--surface-color)] ${
            isXs ? 'rounded-md' : 'rounded-lg'
          } shadow-sm z-10 pointer-events-none transform-gpu will-change-transform`}
          initial={false}
          animate={{
            x: indicator.left,
            y: indicator.top,
            width: indicator.width,
            height: indicator.height,
          }}
          transition={shouldAnimateIndicatorRef.current ? segmentedSpring : { duration: 0 }}
        />
      )}

      {options.map((opt, idx) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative self-stretch flex items-center justify-center gap-1.5 font-semibold whitespace-nowrap transition-colors duration-200 z-20 cursor-pointer border-none bg-transparent select-none ${
              options.length > 2 ? 'flex-auto' : 'flex-1'
            } ${
              isXs
                ? 'px-2.5 py-0.5 text-xs leading-none rounded-md'
                : isSm
                ? 'px-3 py-1 text-xs rounded-lg'
                : 'px-3.5 py-1.5 text-sm rounded-lg'
            } ${
              isActive
                ? 'text-[var(--text-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-color)]'
            } ${buttonClassName}`}
          >
            <span className="relative z-20 flex items-center gap-1.5 pointer-events-none">
              {opt.icon}
              <span>{opt.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { segmentedSpring } from '../../lib/motionPresets';

interface SegmentedTabsProps<T extends string> {
  options: { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: 'md' | 'sm';
  fullWidth?: boolean;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  className = '',
  size = 'md',
  fullWidth = true,
}: SegmentedTabsProps<T>) {
  const id = useId();
  const isSm = size === 'sm';

  return (
    <div
      className={`bg-[var(--highlight-bg)] p-1 rounded-xl relative ${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } ${className}`}
    >
      {options.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative flex items-center justify-center gap-1.5 font-semibold transition-colors duration-200 z-20 cursor-pointer border-none bg-transparent select-none ${
              fullWidth ? 'flex-1' : ''
            } ${
              isSm
                ? 'px-2.5 py-1 text-xs rounded-lg'
                : 'px-3 py-2 text-sm rounded-lg'
            } ${
              isActive
                ? 'text-[var(--text-color)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-color)]'
            }`}
          >
            <span className="relative z-20 flex items-center gap-1.5">
              {opt.icon}
              <span>{opt.label}</span>
            </span>
            {isActive && (
              <motion.div
                layoutId={`seg-pill-${id}`}
                className="absolute inset-0 bg-[var(--surface-color)] rounded-lg shadow-sm z-10"
                transition={segmentedSpring}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

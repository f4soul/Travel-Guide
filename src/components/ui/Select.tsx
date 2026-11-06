import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Check } from 'lucide-react';
import { selectList } from '../../lib/motionPresets';
import { vibrate } from '../../lib/haptics';

export interface SelectOption {
  value: string;
  label: string;
  badge?: string;
  indentLevel?: number;
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
}

export const Select: React.FC<SelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Выберите вариант',
  ariaLabel,
  className = '',
  triggerClassName = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ left: 0, width: 280, maxHeight: 260 });

  const selectedOption = options.find((opt) => opt.value === value);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const spaceBelow = viewportH - rect.bottom - 16;
    const spaceAbove = rect.top - 16;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;

    const width = Math.round(Math.min(Math.max(rect.width, 240), viewportW - 24));
    let left = Math.round(rect.left);
    if (left + width > viewportW - 12) {
      left = Math.round(Math.max(12, viewportW - width - 12));
    }

    if (openUpward) {
      setCoords({
        bottom: Math.round(viewportH - rect.top + 6),
        left,
        width,
        maxHeight: Math.round(Math.min(280, Math.max(160, spaceAbove - 12))),
      });
    } else {
      setCoords({
        top: Math.round(rect.bottom + 6),
        left,
        width,
        maxHeight: Math.round(Math.min(280, Math.max(160, spaceBelow - 12))),
      });
    }
  }, []);

  const handleToggle = () => {
    vibrate(5);
    if (!isOpen) {
      updatePosition();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleScrollOrResize = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, updatePosition]);

  const handleSelect = (optValue: string) => {
    vibrate(6);
    onChange(optValue);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={ariaLabel || placeholder}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`w-full h-[38px] sm:h-[42px] box-border rounded-xl bg-[var(--bg-color)] border px-3 sm:px-3.5 text-xs sm:text-sm font-semibold text-[var(--text-color)] flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
          isOpen
            ? 'border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/15'
            : 'border-[var(--border-color)] hover:border-[var(--border-hover)]'
        } ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {selectedOption?.badge && (
            <span className="inline-flex items-center justify-center h-5 px-1.5 rounded-md bg-[var(--highlight-bg)] border border-[var(--border-color)] text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--accent-color)] shrink-0 leading-none select-none box-border">
              {selectedOption.badge}
            </span>
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[var(--accent-color)]' : ''
          }`}
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={popoverRef}
                role="listbox"
                {...selectList}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: coords.width,
                  maxHeight: coords.maxHeight,
                  zIndex: 700,
                }}
                className="p-1.5 rounded-2xl bg-[var(--surface-color)] border border-[var(--border-color)] shadow-2xl overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex flex-col gap-0.5 select-none antialiased"
              >
                {options.map((opt) => {
                  const isSelected = opt.value === value;
                  const indentPadding =
                    opt.indentLevel && opt.indentLevel > 1
                      ? opt.indentLevel === 2
                        ? 'pl-4'
                        : 'pl-7'
                      : 'pl-2';

                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(opt.value)}
                      className={`w-full ${indentPadding} pr-3 py-2 min-h-[38px] rounded-xl text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer box-border ${
                        isSelected
                          ? 'bg-[var(--accent-color)]/12 text-[var(--accent-color)] font-bold'
                          : 'text-[var(--text-color)] font-medium hover:bg-[var(--highlight-bg)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0 truncate">
                        {opt.badge && (
                          <span
                            className={`inline-flex items-center justify-center h-5 px-1.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider shrink-0 border leading-none select-none box-border ${
                              isSelected
                                ? 'bg-[var(--accent-color)]/15 border-[var(--accent-color)]/30 text-[var(--accent-color)]'
                                : 'bg-[var(--bg-color)] border-[var(--border-color)] text-[var(--text-muted)]'
                            }`}
                          >
                            {opt.badge}
                          </span>
                        )}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {isSelected && (
                        <Check className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};

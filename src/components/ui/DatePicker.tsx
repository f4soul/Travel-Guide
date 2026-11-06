import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { selectList } from '../../lib/motionPresets';
import { vibrate } from '../../lib/haptics';

export interface DatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
  rangeStart?: string; // YYYY-MM-DD
  rangeEnd?: string; // YYYY-MM-DD
  prefixLabel?: string; // e.g., 'С' or 'По'
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

const MONTHS_NOMINATIVE = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

const MONTHS_SHORT = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function parseIsoDate(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toIsoString(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDisplayDate(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${parsed.day} ${MONTHS_SHORT[parsed.month]} ${parsed.year}`;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  minDate,
  maxDate,
  rangeStart,
  rangeEnd,
  prefixLabel,
  placeholder = 'Выберите дату',
  ariaLabel,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoString(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const initialView = useMemo(() => {
    const parsedVal = parseIsoDate(value) || parseIsoDate(minDate) || parseIsoDate(rangeStart);
    if (parsedVal) return { year: parsedVal.year, month: parsedVal.month };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value, minDate, rangeStart]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    openUpward: boolean;
  }>({ left: 0, width: 280, openUpward: false });

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popoverWidth = Math.max(rect.width, 284);
    const estimatedHeight = 328;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + popoverWidth > viewportW - 12) {
      left = Math.max(12, viewportW - popoverWidth - 12);
    }

    if (openUpward) {
      setCoords({
        bottom: viewportH - rect.top + 6,
        left,
        width: popoverWidth,
        openUpward: true,
      });
    } else {
      setCoords({
        top: rect.bottom + 6,
        left,
        width: popoverWidth,
        openUpward: false,
      });
    }
  }, []);

  const handleToggle = () => {
    vibrate(5);
    if (!isOpen) {
      const target = parseIsoDate(value) || parseIsoDate(minDate) || parseIsoDate(rangeStart);
      if (target) {
        setViewYear(target.year);
        setViewMonth(target.month);
      } else {
        const now = new Date();
        setViewYear(now.getFullYear());
        setViewMonth(now.getMonth());
      }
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
    const handleScrollOrResize = () => {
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

  const handlePrevMonth = () => {
    vibrate(4);
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    vibrate(4);
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    // Convert Sunday (0) to 6, Monday (1) to 0
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      isCurrentMonth: boolean;
    }> = [];

    // Leading days from previous month
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      cells.push({
        iso: toIsoString(prevYear, prevMonth, d),
        day: d,
        isCurrentMonth: false,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIsoString(viewYear, viewMonth, d),
        day: d,
        isCurrentMonth: true,
      });
    }

    // Trailing days from next month to fill 6 rows (42 cells) or 5 rows (35 cells)
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    const totalNeeded = cells.length > 35 ? 42 : 35;
    let nextDay = 1;
    while (cells.length < totalNeeded) {
      cells.push({
        iso: toIsoString(nextYear, nextMonth, nextDay),
        day: nextDay,
        isCurrentMonth: false,
      });
      nextDay++;
    }

    return cells;
  }, [viewYear, viewMonth]);

  const isDateDisabled = useCallback(
    (iso: string) => {
      if (minDate && iso < minDate) return true;
      if (maxDate && iso > maxDate) return true;
      return false;
    },
    [minDate, maxDate]
  );

  const handleSelectDay = (iso: string) => {
    if (isDateDisabled(iso)) return;
    vibrate(8);
    onChange(iso);
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    vibrate(5);
    onChange('');
    setIsOpen(false);
  };

  const handleSelectToday = () => {
    const targetIso = minDate && todayIso < minDate ? minDate : todayIso;
    const parsed = parseIsoDate(targetIso);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
    if (!isDateDisabled(targetIso)) {
      vibrate(8);
      onChange(targetIso);
      setIsOpen(false);
    }
  };

  const displayValue = value ? formatDisplayDate(value) : '';

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={ariaLabel || prefixLabel || placeholder}
        aria-expanded={isOpen}
        className={`w-full h-[42px] box-border rounded-xl bg-[var(--bg-color)] border px-3.5 text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
          isOpen
            ? 'border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/15'
            : 'border-[var(--border-color)] hover:border-[var(--border-hover)]'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate">
          {prefixLabel && (
            <span className="px-1.5 py-0.5 rounded-md bg-[var(--highlight-bg)] border border-[var(--border-color)]/70 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] leading-none shrink-0">
              {prefixLabel}
            </span>
          )}
          {displayValue ? (
            <span className="font-medium text-[var(--text-color)] tabular-nums truncate">
              {displayValue}
            </span>
          ) : (
            <span className="font-normal text-[var(--text-muted)] truncate">
              {placeholder}
            </span>
          )}
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {value ? (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              title="Очистить дату"
              className="w-5 h-5 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          ) : (
            <CalendarIcon className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          )}
        </span>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={popoverRef}
                {...selectList}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: coords.width,
                  zIndex: 700,
                }}
                className="p-3 rounded-2xl bg-[var(--surface-color)] border border-[var(--border-color)] shadow-2xl select-none antialiased"
              >
                {/* Calendar Header */}
                <div className="flex items-center justify-between gap-1 mb-2.5">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Предыдущий месяц"
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] border border-transparent hover:border-[var(--border-color)] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="text-xs sm:text-sm font-bold tracking-tight text-[var(--text-color)] tabular-nums">
                    {MONTHS_NOMINATIVE[viewMonth]} {viewYear}
                  </div>

                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Следующий месяц"
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] border border-transparent hover:border-[var(--border-color)] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Weekdays Row */}
                <div className="grid grid-cols-7 gap-0.5 mb-1">
                  {WEEKDAYS_SHORT.map((dayName, idx) => (
                    <div
                      key={dayName}
                      className={`h-6 flex items-center justify-center text-[10px] font-bold uppercase tracking-wider ${
                        idx >= 5 ? 'text-[var(--accent-color)]/80' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {dayName}
                    </div>
                  ))}
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-7 gap-0.5">
                  {calendarDays.map((cell) => {
                    const disabled = isDateDisabled(cell.iso);
                    const isSelected = value === cell.iso;
                    const isRangeStart = Boolean(rangeStart && cell.iso === rangeStart);
                    const isRangeEnd = Boolean(rangeEnd && cell.iso === rangeEnd);
                    const isInRange = Boolean(
                      rangeStart &&
                        rangeEnd &&
                        rangeEnd >= rangeStart &&
                        cell.iso > rangeStart &&
                        cell.iso < rangeEnd
                    );
                    const isToday = cell.iso === todayIso;

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectDay(cell.iso)}
                        className={`relative h-8 rounded-lg text-xs font-semibold tabular-nums flex items-center justify-center transition-colors ${
                          disabled
                            ? 'opacity-25 pointer-events-none text-[var(--text-muted)]'
                            : 'cursor-pointer'
                        } ${
                          isSelected || isRangeStart || isRangeEnd
                            ? 'bg-[var(--accent-color)] text-white font-bold shadow-2xs'
                            : isInRange
                            ? 'bg-[var(--accent-color)]/14 text-[var(--accent-color)] font-bold hover:bg-[var(--accent-color)]/22'
                            : cell.isCurrentMonth
                            ? 'text-[var(--text-color)] hover:bg-[var(--highlight-bg)]'
                            : 'text-[var(--text-muted)]/45 hover:bg-[var(--highlight-bg)]/60'
                        }`}
                      >
                        <span>{cell.day}</span>
                        {isToday && !isSelected && !isRangeStart && !isRangeEnd && (
                          <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[var(--accent-color)]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Footer Actions */}
                <div className="mt-2.5 pt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleSelectToday}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--accent-color)] hover:bg-[var(--accent-color)]/10 transition-colors cursor-pointer"
                  >
                    Сегодня
                  </button>
                  {value && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors cursor-pointer"
                    >
                      Сбросить
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};

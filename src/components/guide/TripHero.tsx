import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Clock, Calendar, Bookmark } from 'lucide-react';
import { TripInfo, getTripCountdown } from '../../lib/tripInfo';
import { useAppStore } from '../../store/useAppStore';
import { useReadingProgress } from '../../hooks/useReadingProgress';

export interface TripHeroProps {
  tripInfo: TripInfo;
  estimatedTime: number;
  firstH1Title?: string | null;
}

const MONTHS_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

/**
 * Форматирует диапазон дат в человекочитаемую русскую строку, например:
 * «10–24 октября 2026» или «28 октября – 5 ноября 2026»
 */
function formatTripDates(from: Date, to: Date): string {
  const d1 = from.getDate();
  const m1 = MONTHS_RU[from.getMonth()];
  const y1 = from.getFullYear();

  const d2 = to.getDate();
  const m2 = MONTHS_RU[to.getMonth()];
  const y2 = to.getFullYear();

  if (d1 === d2 && from.getMonth() === to.getMonth() && y1 === y2) {
    return `${d1} ${m1} ${y1}`;
  }
  if (from.getMonth() === to.getMonth() && y1 === y2) {
    return `${d1}–${d2} ${m1} ${y1}`;
  }
  if (y1 === y2) {
    return `${d1} ${m1} – ${d2} ${m2} ${y1}`;
  }
  return `${d1} ${m1} ${y1} – ${d2} ${m2} ${y2}`;
}

export const TripHero = React.memo(({ tripInfo, estimatedTime, firstH1Title }: TripHeroProps) => {
  const shouldReduceMotion = useReducedMotion();
  const tripCode = useAppStore((s) => s.tripCode);
  const { percent, savedPercent, canResume, resume } = useReadingProgress(tripCode);

  // Защита от дублирования: если текст первого H1 совпадает с tripInfo.title, в hero его не выводим
  const showTitle = Boolean(
    tripInfo.title &&
      (!firstH1Title || tripInfo.title.trim().toLowerCase() !== firstH1Title.trim().toLowerCase())
  );

  // Расчёт дат
  const datesLabel = useMemo(() => {
    if (tripInfo.dateFrom && tripInfo.dateTo) {
      return formatTripDates(tripInfo.dateFrom, tripInfo.dateTo);
    }
    return null;
  }, [tripInfo.dateFrom, tripInfo.dateTo]);

  // Расчёт обратного отсчёта / дня поездки
  const countdown = useMemo(() => {
    return getTripCountdown(tripInfo);
  }, [tripInfo]);

  const showCountdown = countdown.state !== 'unknown' && countdown.label.length > 0;

  return (
    <div id="trip-hero-section" className="w-full max-w-[600px] md:max-w-[580px] lg:max-w-[720px] mx-auto px-4 sm:px-5 md:px-[20px] lg:px-[28px] pt-3 pb-1">
      <motion.section
        aria-label="Карточка поездки"
        initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.25, ease: 'easeOut' }}
        className="bg-[var(--surface-color)] rounded-[16px] border border-[var(--border-color)] p-4 shadow-sm"
      >
        {/* Опциональный заголовок, если не совпадает с первым H1 путеводителя */}
        {showTitle && (
          <h2 className="text-base sm:text-lg font-bold text-[var(--text-color)] mb-2.5 leading-snug">
            {tripInfo.title}
          </h2>
        )}

        {/* 3a: Ряд чипов (время чтения, даты, обратный отсчет) */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-3">
          {/* Чип времени чтения */}
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--highlight-bg)] text-[var(--text-muted)]">
            <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
            <span>~{estimatedTime} мин чтения</span>
          </span>

          {/* Чип дат (если есть) */}
          {datesLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--highlight-bg)] text-[var(--text-muted)]">
              <Calendar className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
              <span>{datesLabel}</span>
            </span>
          )}

          {/* Чип countdown из getTripCountdown (только если state !== 'unknown') */}
          {showCountdown && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--accent-color)] text-white">
              {countdown.label}
            </span>
          )}
        </div>

        {/* 3b: Строка городов маршрута (если есть) */}
        {tripInfo.route && tripInfo.route.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mb-2 text-[10px] sm:text-sm">
            {tripInfo.route.map((city, idx) => (
              <React.Fragment key={idx}>
                <span className="inline-flex items-center px-2.5 py-1 rounded-md font-medium bg-[var(--highlight-bg)] text-[var(--text-muted)]">
                  {city}
                </span>
                {idx < tripInfo.route!.length - 1 && (
                  <span
                    className="text-xs text-[var(--text-muted)] opacity-60 select-none px-0.5"
                    aria-hidden="true"
                  >
                    →
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* 3c & 3d: Прогресс-бар прочитанности и кнопка «Продолжить чтение» */}
        <div className="pt-0.5">
          {/* Тонкий 2px прогресс-бар */}
          <div
            className="w-full h-[2px] bg-[var(--highlight-bg)] rounded-full overflow-hidden mb-2"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Прогресс чтения"
          >
            <div
              className="h-full bg-[var(--accent-color)] transition-all duration-150 rounded-full"
              style={{ width: `${percent}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-muted)] font-medium">
              Прочитано {percent}%
            </span>

            {/* Кнопка-пилюля «Продолжить чтение · N%» (видна только если сохранённый процент >= 3) */}
            {canResume && (
              <button
                type="button"
                onClick={resume}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--highlight-bg)] text-[var(--accent-color)] hover:bg-[var(--accent-color)] hover:text-white border border-[var(--border-color)] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                aria-label={`Продолжить чтение с ${savedPercent}%`}
              >
                <Bookmark className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Продолжить чтение · {savedPercent}%</span>
              </button>
            )}
          </div>
        </div>
      </motion.section>
    </div>
  );
});

TripHero.displayName = 'TripHero';

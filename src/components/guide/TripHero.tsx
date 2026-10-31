import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Clock, Calendar, Plane, ArrowRight } from 'lucide-react';
import {
  TripInfo,
  formatTripDates,
  getTripCountdown,
  getTripPhase,
  getTripDurationDays,
  formatTripDuration,
  formatRoutePointsCount,
} from '../../lib/tripInfo';
import { useAppStore } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useReadingProgress } from '../../hooks/useReadingProgress';

export interface TripHeroProps {
  tripInfo: TripInfo;
  estimatedTime: number;
  firstH1Title?: string | null;
}

export const TripHero = React.memo(({ tripInfo, estimatedTime, firstH1Title }: TripHeroProps) => {
  const shouldReduceMotion = useReducedMotion();
  const tripCode = useAppStore((s) => s.tripCode);
  const currentTrip = useLibraryStore((s) =>
    tripCode ? s.libraryTrips.find((t) => t.tripCode === tripCode) : undefined
  );
  const { percent, savedPercent, canResume, resume } = useReadingProgress(tripCode);

  const accentColor = currentTrip?.meta.accentColor || '';
  const accentDark = currentTrip?.meta.accentColorDark || accentColor;

  const displayTitle = currentTrip?.meta.title || tripInfo.title || firstH1Title;

  // Расчёт дат и длительности через единый канонический форматтер
  const datesLabel = useMemo(() => {
    if (tripInfo.dateFrom && tripInfo.dateTo) {
      return formatTripDates(tripInfo.dateFrom, tripInfo.dateTo);
    }
    return null;
  }, [tripInfo.dateFrom, tripInfo.dateTo]);

  const durationDays = useMemo(() => getTripDurationDays(tripInfo), [tripInfo]);
  const phase = useMemo(() => getTripPhase(tripInfo), [tripInfo]);
  const countdown = useMemo(() => getTripCountdown(tripInfo), [tripInfo]);

  const route = tripInfo.route && tripInfo.route.length > 0 ? tripInfo.route : null;
  const routeCount = route ? route.length : 0;

  const desktopGridCols =
    routeCount === 2
      ? 'sm:grid-cols-2'
      : routeCount === 3
      ? 'sm:grid-cols-3'
      : 'sm:grid-cols-4';

  return (
    <div
      id="trip-hero-section"
      className="w-full max-w-[600px] md:max-w-[580px] lg:max-w-[720px] mx-auto px-4 sm:px-5 md:px-[20px] lg:px-[28px] pt-2.5 pb-1.5"
    >
      <motion.article
        aria-label="Карточка поездки"
        initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: 'easeOut' }}
        className="lib-accent relative overflow-hidden rounded-[1.5rem] sm:rounded-[1.75rem] bg-[var(--surface-color)] border border-[color-mix(in_srgb,var(--ta)_22%,var(--border-color))] shadow-sm"
        style={{
          ...(accentColor ? { '--trip-accent': accentColor } : {}),
          ...(accentDark ? { '--trip-accent-dark': accentDark } : {}),
        } as React.CSSProperties}
      >
        {/* Мягкое радиальное свечение в цвет акцента поездки */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full blur-3xl opacity-60"
          style={{ background: 'color-mix(in srgb, var(--ta) 16%, transparent)' }}
        />

        <div className="relative p-4 sm:p-6">
          {/* Верхняя строка шапки: Крупный журнальный заголовок Literata слева + Бейдж статуса справа */}
          <div className="flex items-center justify-between gap-3">
            {displayTitle ? (
              <h2 className="font-serif text-2xl sm:text-[32px] font-bold tracking-tight leading-[1.12] text-[var(--text-color)] min-w-0 truncate">
                {displayTitle}
              </h2>
            ) : (
              <div />
            )}

            {/* Календарный статус по датам в правом верхнем углу */}
            {phase === 'active' && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 select-none shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>{countdown.label || 'В пути'}</span>
              </div>
            )}
            {phase === 'upcoming' && (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border select-none shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ta) 12%, transparent)',
                  color: 'var(--tad)',
                  borderColor: 'color-mix(in srgb, var(--ta) 30%, transparent)',
                }}
              >
                <Plane className="w-3 h-3" />
                <span>{countdown.label || 'Скоро'}</span>
              </div>
            )}
            {phase === 'past' && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--highlight-bg)] text-[var(--text-muted)] border border-[var(--border-color)] select-none shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]/60" />
                <span>Завершена</span>
              </div>
            )}
          </div>

          {/* Вычисленная формула поездки на всю ширину карточки: Даты · Дни · Точки маршрута */}
          {(datesLabel || durationDays || routeCount > 0) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] tabular-nums">
              {datesLabel && (
                <span className="inline-flex items-center gap-1.5 text-[var(--text-color)] font-semibold whitespace-nowrap">
                  <Calendar
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--ta)' }}
                  />
                  <span>{datesLabel}</span>
                </span>
              )}
              {datesLabel && durationDays && (
                <span className="opacity-40 select-none" aria-hidden="true">
                  ·
                </span>
              )}
              {durationDays && (
                <span className="whitespace-nowrap">{formatTripDuration(durationDays)}</span>
              )}
              {(datesLabel || durationDays) && routeCount > 0 && (
                <span className="opacity-40 select-none" aria-hidden="true">
                  ·
                </span>
              )}
              {routeCount > 0 && (
                <span className="whitespace-nowrap">{formatRoutePointsCount(routeCount)}</span>
              )}
            </div>
          )}

          {/* Блок маршрута (Гибрид 01 + 02: соединённый трек с узлами 01..N) */}
          {route && routeCount > 0 && (
            <div className="mt-3.5 pt-3.5 border-t border-[var(--border-color)]/80">
              <div
                className={`grid grid-cols-2 ${desktopGridCols} gap-y-2.5 gap-x-3 sm:gap-x-0 relative`}
              >
                {/* Горизонтальная соединительная нить (на десктопе при <= 4 узлах в ряду) */}
                {routeCount <= 4 && (
                  <div
                    aria-hidden="true"
                    className="hidden sm:block absolute top-[9px] left-4 right-4 h-px bg-[var(--border-color)]"
                  />
                )}

                {route.map((city, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === routeCount - 1;
                  const isRightAligned = routeCount <= 4 && isLast;
                  const stepNum = String(idx + 1).padStart(2, '0');

                  return (
                    <div
                      key={`${city}-${idx}`}
                      className={`relative flex sm:flex-col items-baseline sm:items-start gap-1.5 sm:gap-1 min-w-0 ${
                        isRightAligned
                          ? 'sm:items-end sm:text-right sm:pl-2'
                          : 'sm:items-start pr-1'
                      }`}
                    >
                      <div
                        className={`inline-flex items-baseline gap-1.5 bg-[var(--surface-color)] z-10 shrink-0 ${
                          isFirst
                            ? 'sm:pr-2'
                            : isRightAligned
                            ? 'sm:pl-2'
                            : 'sm:px-1.5'
                        }`}
                      >
                        {isFirst ? (
                          <span
                            className="w-2 h-2 rounded-full ring-4 ring-[var(--surface-color)] shrink-0 self-center"
                            style={{ background: 'var(--ta)' }}
                          />
                        ) : isLast ? (
                          <span
                            className="w-2 h-2 rounded-full border-2 shrink-0 self-center"
                            style={{
                              borderColor: 'var(--ta)',
                              background: 'var(--surface-color)',
                            }}
                          />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-[var(--text-muted)]/50 shrink-0 self-center" />
                        )}

                        <span
                          className={`text-[10px] leading-none uppercase tracking-wider tabular-nums whitespace-nowrap ${
                            isFirst
                              ? 'font-bold'
                              : 'font-semibold text-[var(--text-muted)]'
                          }`}
                          style={isFirst ? { color: 'var(--ta)' } : undefined}
                        >
                          {isFirst
                            ? `${stepNum} · Старт`
                            : isLast
                            ? `${stepNum} · Финиш`
                            : stepNum}
                        </span>
                      </div>

                      <span
                        className={`text-[13px] sm:text-sm leading-snug truncate max-w-full ${
                          isFirst || isLast
                            ? 'font-semibold text-[var(--text-color)]'
                            : 'font-medium text-[var(--text-color)]/90'
                        }`}
                        title={city}
                      >
                        {city}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Заземлённый футер в одну строку: Время чтения + Прогресс + CTA */}
        <div className="relative px-3.5 sm:px-6 py-2.5 sm:py-3 bg-[var(--highlight-bg)]/55 border-t border-[var(--border-color)]/80 flex items-center justify-between gap-2 sm:gap-3 flex-nowrap">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-medium text-[var(--text-muted)] shrink-0 tabular-nums whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 opacity-75 shrink-0" />
              <span>~{estimatedTime} мин</span>
            </span>

            <span className="hidden sm:inline text-[var(--border-color)] select-none" aria-hidden="true">
              |
            </span>

            <div className="flex items-center gap-2 flex-1 min-w-0 max-w-[200px]">
              <div
                className="flex-1 min-w-[36px] h-1.5 rounded-full bg-[var(--border-color)] overflow-hidden"
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Прогресс чтения"
              >
                <div
                  className="h-full w-full rounded-full origin-left will-change-transform"
                  style={{
                    transform: `scaleX(${percent / 100})`,
                    background: 'var(--ta)',
                  }}
                />
              </div>
              <span className="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums whitespace-nowrap shrink-0">
                {percent === 100 ? '✓ 100%' : `${percent}%`}
              </span>
            </div>
          </div>

          {canResume && (
            <button
              type="button"
              onClick={resume}
              style={{ background: 'var(--tad)' }}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-white text-[11px] sm:text-xs font-semibold shadow-xs hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer shrink-0 tabular-nums whitespace-nowrap"
              aria-label={`Продолжить чтение с ${savedPercent}%`}
            >
              <span>Продолжить с {savedPercent}%</span>
              <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      </motion.article>
    </div>
  );
});

TripHero.displayName = 'TripHero';


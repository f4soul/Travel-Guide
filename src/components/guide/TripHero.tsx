import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Clock, Calendar, Plane, ArrowRight } from 'lucide-react';
import {
  TripInfo,
  formatShortTripTitle,
  formatTripDates,
  getTripCountdown,
  getTripPhase,
  getTripDurationDays,
  formatTripDuration,
  formatRoutePointsCount,
  buildMobileRouteRows,
  buildDesktopRouteRows,
} from '../../lib/tripInfo';
import { useAppStore } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useReadingProgress } from '../../hooks/useReadingProgress';
import { RouteSerpentineRows } from '../ui/RouteSerpentineRows';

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

  const rawTitle = (currentTrip?.meta.title && currentTrip.meta.title !== 'Nomadic')
    ? currentTrip.meta.title
    : (tripInfo.title || firstH1Title || currentTrip?.meta.title);
  const displayTitle = rawTitle ? formatShortTripTitle(rawTitle, rawTitle) : null;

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

  const mobileRouteRows = useMemo(
    () => (route ? buildMobileRouteRows(route) : []),
    [route]
  );

  const desktopRouteRows = useMemo(
    () => (route ? buildDesktopRouteRows(route) : []),
    [route]
  );

  // Если пользователь в самом верху страницы (percent === 0), но есть сохранённый прогресс (canResume),
  // отображаем на треке сохранённый прогресс, чтобы полоса и кнопка «Продолжить с N%» были синхронны.
  const displayPercent = canResume && percent === 0 ? savedPercent : percent;

  return (
    <div
      id="trip-hero-section"
      className="w-full max-w-[640px] md:max-w-[640px] lg:max-w-[720px] mx-auto px-[18px] sm:px-5 md:px-[24px] lg:px-[28px] pt-2.5 pb-1"
    >
      <motion.article
        aria-label="Карточка поездки"
        initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: 'easeOut' }}
        className="lib-accent relative overflow-hidden rounded-[1.35rem] sm:rounded-[1.75rem] bg-[var(--surface-color)] border border-[color-mix(in_srgb,var(--ta)_22%,var(--border-color))] shadow-sm"
      >
        {/* Мягкое радиальное свечение в цвет акцента поездки */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full blur-3xl opacity-60"
          style={{ background: 'color-mix(in srgb, var(--ta) 16%, transparent)' }}
        />

        <div className="relative px-4 pt-3.5 pb-3 sm:p-6">
          {/* Верхняя строка шапки: Крупный журнальный заголовок Literata слева + Бейдж статуса справа вверху */}
          <div className="flex items-start justify-between gap-2.5 sm:gap-3">
            {displayTitle ? (
              <h2 className="font-serif text-[20px] sm:text-[24px] lg:text-[28px] font-bold tracking-tight leading-[1.16] text-[var(--text-color)] min-w-0">
                {displayTitle}
              </h2>
            ) : (
              <div />
            )}

            {/* Календарный статус по датам в правом верхнем углу (выровнен по первой строке заголовка) */}
            {phase === 'active' && (
              <div className="mt-0.5 sm:mt-1 inline-flex items-center justify-center gap-1.5 h-5 sm:h-6 px-2 sm:px-2.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 select-none shrink-0 box-border leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="leading-none tabular-nums translate-y-[-0.5px]">{countdown.label || 'В пути'}</span>
              </div>
            )}
            {phase === 'upcoming' && (
              <div
                className="mt-0.5 sm:mt-1 inline-flex items-center justify-center gap-1.5 h-5 sm:h-6 px-2 sm:px-2.5 rounded-full text-[10px] sm:text-[11px] font-bold border select-none shrink-0 box-border leading-none"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ta) 12%, transparent)',
                  color: 'var(--tad)',
                  borderColor: 'color-mix(in srgb, var(--ta) 30%, transparent)',
                }}
              >
                <Plane className="w-3 h-3 shrink-0" />
                <span className="leading-none tabular-nums translate-y-[-0.5px]">{countdown.label || 'Скоро'}</span>
              </div>
            )}
            {phase === 'past' && (
              <div className="mt-1 sm:mt-1.5 inline-flex items-center justify-center gap-1.5 h-5 sm:h-6 px-2 sm:px-2.5 rounded-full text-[10px] sm:text-[11px] font-semibold bg-[var(--highlight-bg)] text-[var(--text-muted)] border border-[var(--border-color)] select-none shrink-0 box-border leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]/60 shrink-0" />
                <span className="leading-none translate-y-[-0.5px]">Завершена</span>
              </div>
            )}
          </div>

          {/* Вычисленная формула поездки на всю ширину карточки: Даты · Дни · Точки маршрута */}
          {(datesLabel || durationDays || routeCount > 0) && (
            <div className="mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs sm:text-[13px] font-medium text-[var(--text-muted)] tabular-nums">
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

          {/* Блок маршрута: Сквозная пунктирная акцентная «змейка» + чипы с бубликом старта и точкой финиша */}
          {route && routeCount > 0 && (
            <div className="mt-2.5 pt-2.5 sm:mt-3.5 sm:pt-3.5 border-t border-[var(--border-color)]/80">
              {/* Мобильный вид (< sm): 2–3 города в строке со змейкой */}
              <RouteSerpentineRows
                rows={mobileRouteRows}
                routeCount={routeCount}
                keyPrefix="mob"
                size="compact"
                className="sm:hidden"
              />

              {/* Планшетный и десктопный вид (>= sm): до 4 городов в 1 ряд, при 5+ — по 3 в ряд со змейкой */}
              <RouteSerpentineRows
                rows={desktopRouteRows}
                routeCount={routeCount}
                keyPrefix="desk"
                size="desktop"
                className="hidden sm:flex"
              />
            </div>
          )}
        </div>

        {/* Заземлённый футер в одну строку: Время чтения + Прогресс + CTA */}
        <div className="relative px-3.5 sm:px-6 py-2 sm:py-3 bg-[var(--highlight-bg)]/55 border-t border-[var(--border-color)]/80 flex items-center justify-between gap-2.5 sm:gap-3 flex-nowrap">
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
                aria-valuenow={displayPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Прогресс чтения"
              >
                <div
                  className="h-full w-full rounded-full origin-left will-change-transform"
                  style={{
                    transform: `scaleX(${displayPercent / 100})`,
                    background: 'var(--ta)',
                  }}
                />
              </div>
              <span
                className={`${
                  canResume ? 'hidden sm:inline' : 'inline'
                } text-[11px] font-semibold text-[var(--text-muted)] tabular-nums whitespace-nowrap shrink-0`}
              >
                {displayPercent === 100 ? '✓ 100%' : `${displayPercent}%`}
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


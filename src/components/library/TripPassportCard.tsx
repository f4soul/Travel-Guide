import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cardItem, inlineBadgeChip, popoverTop, popoverBottom } from '../../lib/motionPresets';
import { LibraryTrip } from '../../store/useLibraryStore';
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
  buildCardDesktopRouteRows,
} from '../../lib/tripInfo';
import {
  Share2,
  MoreHorizontal,
  FileText,
  Lock,
  KeyRound,
  Trash2,
  FileEdit,
  RefreshCw,
  Download,
  Shield,
  Copy,
  ArrowRight,
  CloudOff,
  Plane,
  Calendar,
} from 'lucide-react';
import { copyToClipboard } from '../../lib/toast';
import { RouteSerpentineRows } from '../ui/RouteSerpentineRows';

interface TripPassportCardProps {
  trip: LibraryTrip;
  /** Распарсенные метаданные гайда (маршрут, даты). Грузит LibraryScreen из кэша. */
  info: TripInfo | null;
  isCurrent: boolean;
  /** Гайд сохранён в IndexedDB — доступен офлайн */
  isOfflineReady: boolean;
  /** Локальный прогресс чтения 0..100 (localStorage устройства) */
  readingPercent: number;
  onOpen: (code: string) => void;
  onOpenNotes: (code: string) => void;
  onShare: (trip: LibraryTrip) => void;
  onDownload: (trip: LibraryTrip) => void;
  onEditGuide?: (code: string) => void;
  onUpdateGuide: (code: string) => void;
  onOpenSecurity: (trip: LibraryTrip) => void;
  onDelete: (trip: LibraryTrip) => void;
  isMenuOpen: boolean;
  onToggleMenu: (e: React.MouseEvent) => void;
  onCloseMenu: () => void;
}

const MENU_SPACE_PX = 190;

export const TripPassportCard = React.memo(({
  trip,
  info,
  isCurrent,
  isOfflineReady,
  readingPercent,
  onOpen,
  onOpenNotes,
  onShare,
  onDownload,
  onEditGuide,
  onUpdateGuide,
  onOpenSecurity,
  onDelete,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
}: TripPassportCardProps) => {
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const [menuUp, setMenuUp] = useState(false);

  // Фаза поездки: единый источник истины — getTripPhase из lib/tripInfo
  const phase = useMemo(() => getTripPhase(info), [info]);
  const countdown = useMemo(() => (info ? getTripCountdown(info) : null), [info]);
  const durationDays = useMemo(() => getTripDurationDays(info), [info]);

  const accentColor = trip.meta.accentColor || '';
  const accentDark = trip.meta.accentColorDark || accentColor;
  const rawTitle = (trip.meta.title && trip.meta.title !== 'Nomadic')
    ? trip.meta.title
    : (info?.title || trip.meta.title || 'Новая поездка');
  const displayTitle = formatShortTripTitle(rawTitle, rawTitle);
  const routeList = info?.route && info.route.length > 0 ? info.route : null;
  const routeCount = routeList ? routeList.length : 0;

  // Разбивка маршрута с учётом реальной ширины карточки в сетке:
  // - < lg (мобильные и портретный планшет в 2 колонки ~320-350px): по 2–3 города в ряд без обрезаний
  // - >= lg (широкий планшет и ПК в 2 колонки ~420-440px): 4 города в 1 ряд при компактных названиях («Китай») или 2+2 («Кения»), 5+ по 3 в ряд
  const mobileRouteRows = useMemo(
    () => (routeList ? buildMobileRouteRows(routeList) : []),
    [routeList]
  );

  const desktopGridRouteRows = useMemo(
    () => (routeList ? buildCardDesktopRouteRows(routeList) : []),
    [routeList]
  );

  const tripDates = info?.dateFrom && info?.dateTo
    ? formatTripDates(info.dateFrom, info.dateTo)
    : null;

  const clampedPercent = Math.min(100, Math.max(0, Math.round(readingPercent || 0)));

  // Меню «…»: открывается вниз, флипает вверх только если в самом низу окна нет места
  const handleToggleMenu = (e: React.MouseEvent) => {
    if (!isMenuOpen) {
      const rect = menuBtnRef.current?.getBoundingClientRect();
      if (rect) {
        const spaceBottom = window.innerHeight - rect.bottom;
        setMenuUp(spaceBottom < MENU_SPACE_PX && rect.top > 300);
      }
    }
    onToggleMenu(e);
  };

  // Escape закрывает только меню (capture-фаза)
  useEffect(() => {
    if (!isMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onCloseMenu();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isMenuOpen, onCloseMenu]);

  // Клавиатурный доступ: карточка — интерактивный элемент (Enter/Space открывают)
  const handleCardKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    e.preventDefault();
    onOpen(trip.tripCode);
  };

  // Честный календарный статус по датам
  const badge: 'current' | 'active' | 'upcoming' | 'past' | null = useMemo(() => {
    if (phase === 'active') return isCurrent ? 'current' : 'active';
    if (phase === 'upcoming') return 'upcoming';
    if (phase === 'past') return 'past';
    if (isCurrent) return 'current';
    return null;
  }, [phase, isCurrent]);

  const hasMetaFormula = Boolean(tripDates || durationDays || routeCount > 0);

  return (
    <motion.div
      {...cardItem}
      onClick={() => onOpen(trip.tripCode)}
      onKeyDown={handleCardKeyDown}
      role="button"
      tabIndex={0}
      aria-label={`${displayTitle}. Открыть путеводитель`}
      className={`lib-accent pointer-events-auto isolate transform-gpu group relative rounded-2xl md:rounded-3xl cursor-pointer border transition-[border-color,box-shadow,background-color] duration-200 flex flex-col justify-between outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-color)]/50 ${
        isCurrent
          ? 'bg-[var(--surface-color)] border-[color-mix(in_srgb,var(--ta)_50%,var(--border-color))] shadow-sm'
          : 'bg-[var(--surface-color)] border-[color-mix(in_srgb,var(--ta)_26%,var(--border-color))] hover:border-[var(--border-hover)] hover:shadow-md'
      } ${isMenuOpen ? 'z-30' : 'z-0 hover:z-10'}`}
      style={{
        ...(accentColor ? { '--trip-accent': accentColor } : {}),
        ...(accentDark ? { '--trip-accent-dark': accentDark } : {}),
      } as React.CSSProperties}
    >
      {/* Внутренний слой для мягкого свечения (корень остаётся без overflow-hidden для авто-флипа меню «…») */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden">
        <div
          className="absolute -top-16 -right-16 w-48 h-48 rounded-full blur-3xl opacity-50"
          style={{ background: 'color-mix(in srgb, var(--ta) 15%, transparent)' }}
        />
      </div>

      {/* Меню опций — absolute в правом верхнем углу */}
      <div className="absolute top-3.5 right-3.5 md:top-4 md:right-4 z-40">
        <button
          ref={menuBtnRef}
          type="button"
          onClick={handleToggleMenu}
          className={`w-9 h-9 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors duration-150 border ${
            isMenuOpen
              ? 'bg-[var(--highlight-bg)] border-[var(--border-color)] text-[var(--text-color)] shadow-xs'
              : 'bg-transparent hover:bg-[var(--highlight-bg)] border-transparent hover:border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-color)]'
          }`}
          aria-label="Опции поездки"
          aria-expanded={isMenuOpen}
          title="Опции"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {/* Выпадающее меню с флипом вверх у нижних карточек */}
        <div
          className={`absolute right-0 z-40 pointer-events-none ${
            menuUp ? 'bottom-full mb-1.5' : 'mt-1.5'
          }`}
        >
          <AnimatePresence>
            {isMenuOpen && (
              <motion.div
                {...(menuUp ? popoverBottom : popoverTop)}
                className="pointer-events-auto isolate antialiased w-56 sm:w-52 p-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-xl flex flex-col gap-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onShare(trip); }}
                  className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium box-border"
                >
                  <Share2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Поделиться</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); copyToClipboard(trip.tripCode, `Код поездки скопирован: ${trip.tripCode}`); }}
                  className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium box-border"
                >
                  <Copy className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Копировать код</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onDownload(trip); }}
                  className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium box-border"
                >
                  <Download className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Скачать (.md)</span>
                </button>

                {onEditGuide && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onCloseMenu(); onEditGuide(trip.tripCode); }}
                    className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium box-border"
                  >
                    <FileEdit className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    <span>Редактировать гайд</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onUpdateGuide(trip.tripCode); }}
                  className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium box-border"
                >
                  <RefreshCw className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Обновить гайд</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onOpenSecurity(trip); }}
                  className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium box-border"
                >
                  <Shield className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Безопасность</span>
                </button>

                <div className="my-1 h-px bg-[var(--border-color)]/60" />

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onDelete(trip); }}
                  className="w-full text-left px-3.5 py-2.5 sm:py-2 min-h-[40px] sm:min-h-[36px] text-xs sm:text-sm rounded-xl flex items-center gap-2.5 hover:bg-red-500/10 text-red-500 hover:text-red-600 transition-colors cursor-pointer border-none font-medium box-border"
                >
                  <Trash2 className="w-4 h-4 text-red-500 shrink-0" />
                  <span>Убрать из списка</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Основное тело карточки */}
      <div className="relative p-4 md:p-5 flex-1 flex flex-col">
        {/* Верхняя строка: Статус + Индикаторы (Офлайн / Закрыта / PIN) слева */}
        <div className="flex items-center justify-between gap-2 pr-9 min-h-[24px]">
          <div className="flex items-center gap-2 flex-wrap">
            {badge === 'current' && (
              <span className="inline-flex items-center justify-center gap-1.5 text-[11px] font-bold h-6 px-2.5 rounded-full bg-[var(--accent-color)]/15 text-[var(--accent-color)] border border-[var(--accent-color)]/30 select-none box-border leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] animate-pulse shrink-0" />
                <span className="leading-none translate-y-[-0.5px]">Сейчас открыта</span>
              </span>
            )}
            {badge === 'active' && (
              <span className="inline-flex items-center justify-center gap-1.5 text-[11px] font-bold h-6 px-2.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 select-none box-border leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="leading-none tabular-nums translate-y-[-0.5px]">{countdown?.label || 'В пути'}</span>
              </span>
            )}
            {badge === 'upcoming' && (
              <span
                className="inline-flex items-center justify-center gap-1.5 text-[11px] font-bold h-6 px-2.5 rounded-full border select-none box-border leading-none"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ta) 12%, transparent)',
                  color: 'var(--tad)',
                  borderColor: 'color-mix(in srgb, var(--ta) 30%, transparent)',
                }}
              >
                <Plane className="w-3 h-3 shrink-0" />
                <span className="leading-none tabular-nums translate-y-[-0.5px]">{countdown?.label || 'Скоро'}</span>
              </span>
            )}
            {badge === 'past' && (
              <span className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold h-6 px-2.5 rounded-full bg-[var(--highlight-bg)] text-[var(--text-muted)] border border-[var(--border-color)] select-none box-border leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]/60 shrink-0" />
                <span className="leading-none translate-y-[-0.5px]">Завершена</span>
              </span>
            )}

            {/* Чип с кодом поездки для быстрой навигации и копирования в 1 клик */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                copyToClipboard(trip.tripCode, `Код поездки скопирован: ${trip.tripCode}`);
              }}
              title="Нажмите, чтобы скопировать код поездки"
              className="inline-flex items-center justify-center gap-1.5 h-6 px-2.5 rounded-full bg-[var(--highlight-bg)]/80 hover:bg-[var(--highlight-bg)] border border-[var(--border-color)] hover:border-[var(--accent-color)]/40 text-[11px] font-mono font-bold tracking-[0.12em] uppercase text-[var(--text-color)] cursor-pointer active:scale-95 transition-all select-none box-border leading-none"
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: accentColor || 'var(--accent-color)' }}
              />
              <span className="leading-none translate-y-[-0.5px]">{trip.tripCode}</span>
            </button>

            <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]/75">
              <AnimatePresence initial={false}>
                {isOfflineReady && (
                  <motion.span
                    key="badge-offline"
                    {...inlineBadgeChip}
                    className="inline-flex items-center overflow-hidden"
                    title="Путеводитель сохранён — доступен без интернета"
                  >
                    <CloudOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                  </motion.span>
                )}
                {trip.meta.isLocked && (
                  <motion.span
                    key="badge-locked"
                    {...inlineBadgeChip}
                    className="inline-flex items-center overflow-hidden"
                    title="Поездка закрыта для новых участников"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                  </motion.span>
                )}
                {trip.meta.hasPin && (
                  <motion.span
                    key="badge-pin"
                    {...inlineBadgeChip}
                    className="inline-flex items-center overflow-hidden"
                    title="Защищено PIN-кодом"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          </div>
        </div>

        {/* Заголовок Literata + Формула метаданных на всю ширину карточки */}
        <div className="mt-2.5 min-w-0">
          <h3 className="font-serif text-xl md:text-[21px] lg:text-2xl font-bold text-[var(--text-color)] tracking-tight leading-snug line-clamp-2">
            {displayTitle}
          </h3>

          {hasMetaFormula ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-medium text-[var(--text-muted)] tabular-nums">
              {tripDates && (
                <span className="inline-flex items-center gap-1.5 text-[var(--text-color)] font-semibold whitespace-nowrap">
                  <Calendar
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: 'var(--ta)' }}
                  />
                  <span>{tripDates}</span>
                </span>
              )}
              {tripDates && durationDays && (
                <span className="opacity-40 select-none" aria-hidden="true">
                  ·
                </span>
              )}
              {durationDays && (
                <span className="whitespace-nowrap">{formatTripDuration(durationDays, true)}</span>
              )}
              {(tripDates || durationDays) && routeCount > 0 && (
                <span className="opacity-40 select-none" aria-hidden="true">
                  ·
                </span>
              )}
              {routeCount > 0 && (
                <span className="whitespace-nowrap">{formatRoutePointsCount(routeCount, true)}</span>
              )}
            </div>
          ) : trip.meta.subtitle ? (
            <p className="mt-1 text-xs font-medium text-[var(--text-muted)] truncate">
              {trip.meta.subtitle}
            </p>
          ) : null}
        </div>

        {/* Связанная нить маршрута (сквозная пунктирная акцентная «змейка» + чипы строго по левой/правой направляющим карточки) */}
        {routeCount > 0 && (
          <div className="mt-3 pt-2.5 sm:pt-3 border-t border-[var(--border-color)]/70">
            {/* Мобильный и портретно-планшетный вид (< lg): 2–3 города в строке со змейкой без троеточий */}
            <RouteSerpentineRows
              rows={mobileRouteRows}
              routeCount={routeCount}
              keyPrefix="card-mob"
              size="compact"
              className="lg:hidden"
            />

            {/* Десктопный вид в 2 колонки (>= lg): до 4 коротких городов в 1 ряд («Китай») или 2+2 («Кения»), 5+ по 3 в ряд */}
            <RouteSerpentineRows
              rows={desktopGridRouteRows}
              routeCount={routeCount}
              keyPrefix="card-desk"
              size="compact"
              className="hidden lg:flex"
            />
          </div>
        )}

        {/* Тонкий прогресс-бар с подписью (единый стиль с TripHero) */}
        <div
          className="mt-auto pt-3.5 flex items-center gap-2.5"
          title={`Прочитано ${clampedPercent}%`}
        >
          <div className="flex-1 h-1.5 rounded-full bg-[var(--border-color)] overflow-hidden">
            <div
              className="h-full w-full origin-left transition-transform rounded-full"
              style={{
                transform: `scaleX(${clampedPercent / 100})`,
                backgroundColor: 'var(--ta)',
              }}
            />
          </div>
          <span className="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
            {clampedPercent === 100 ? '✓ 100%' : `${clampedPercent}%`}
          </span>
        </div>
      </div>

      {/* Заземлённый подвал действий Библиотеки */}
      <div className="relative px-4 md:px-5 py-2.5 rounded-b-[inherit] bg-[var(--highlight-bg)]/45 border-t border-[var(--border-color)]/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onShare(trip); }}
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center justify-center transition-colors border border-[var(--border-color)] cursor-pointer shrink-0"
            title="Поделиться поездкой"
            aria-label="Поделиться поездкой"
          >
            <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpenNotes(trip.tripCode); }}
            className="h-9 sm:h-8 px-3.5 sm:px-3 rounded-full bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] text-xs sm:text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors border border-[var(--border-color)] cursor-pointer shrink-0"
            title="Открыть заметки"
          >
            <FileText className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            <span>Заметки</span>
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen(trip.tripCode); }}
          style={{ background: 'var(--tad)' }}
          className="h-9 sm:h-8 px-4 sm:px-3.5 rounded-full text-white text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 shadow-xs hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer shrink-0"
        >
          <span>{isCurrent ? 'Читать' : 'Открыть'}</span>
          <ArrowRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>
      </div>
    </motion.div>
  );
});


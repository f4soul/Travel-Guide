import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cardItem, popoverTop } from '../../lib/motionPresets';
import { LibraryTrip } from '../../store/useLibraryStore';
import {
  TripInfo,
  formatTripDates,
  getTripCountdown,
  getTripPhase,
  getTripDurationDays,
  formatTripDuration,
  formatRoutePointsCount,
} from '../../lib/tripInfo';
import {
  Share2,
  MoreHorizontal,
  FileText,
  Lock,
  KeyRound,
  Trash2,
  FileEdit,
  Download,
  Shield,
  Copy,
  ArrowRight,
  CloudOff,
  Plane,
} from 'lucide-react';
import { copyToClipboard } from '../../lib/toast';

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
  onUpdateGuide: (code: string) => void;
  onOpenSecurity: (trip: LibraryTrip) => void;
  onDelete: (trip: LibraryTrip) => void;
  isMenuOpen: boolean;
  onToggleMenu: (e: React.MouseEvent) => void;
  onCloseMenu: () => void;
}

const MENU_SPACE_PX = 320;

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
  const displayTitle = trip.meta.title || info?.title || 'Новая поездка';
  const routeList = info?.route && info.route.length > 0 ? info.route : null;
  const routeCount = routeList ? routeList.length : 0;

  // Компактный срез для 1-строчной связанной нити маршрута (до 4 узлов)
  const displayRouteNodes = useMemo(() => {
    if (!routeList) return null;
    if (routeList.length <= 4) return routeList;
    return [routeList[0], routeList[1], '…', routeList[routeList.length - 1]];
  }, [routeList]);

  const tripDates = info?.dateFrom && info?.dateTo
    ? formatTripDates(info.dateFrom, info.dateTo)
    : null;

  const clampedPercent = Math.min(100, Math.max(0, Math.round(readingPercent || 0)));

  // Меню «…»: флип вверх, если снизу меньше ~320px
  const handleToggleMenu = (e: React.MouseEvent) => {
    if (!isMenuOpen) {
      const rect = menuBtnRef.current?.getBoundingClientRect();
      if (rect) {
        const spaceBottom = window.innerHeight - rect.bottom;
        setMenuUp(spaceBottom < MENU_SPACE_PX && rect.top > MENU_SPACE_PX);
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
      layout="position"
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
          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors duration-150 border ${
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
                {...popoverTop}
                className="pointer-events-auto isolate transform-gpu will-change-[transform,opacity] w-52 p-1.5 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-2xl shadow-xl flex flex-col gap-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onShare(trip); }}
                  className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                >
                  <Share2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Поделиться</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); copyToClipboard(trip.tripCode, `Код поездки скопирован: ${trip.tripCode}`); }}
                  className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                >
                  <Copy className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Копировать код</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onDownload(trip); }}
                  className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                >
                  <Download className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Скачать (.md)</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onUpdateGuide(trip.tripCode); }}
                  className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                >
                  <FileEdit className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Обновить гайд</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onOpenSecurity(trip); }}
                  className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-[var(--highlight-bg)] text-[var(--text-color)] transition-colors cursor-pointer border-none font-medium"
                >
                  <Shield className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <span>Безопасность</span>
                </button>

                <div className="my-1 h-px bg-[var(--border-color)]/60" />

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCloseMenu(); onDelete(trip); }}
                  className="w-full text-left px-3 py-2 text-xs md:text-sm rounded-xl flex items-center gap-2.5 hover:bg-red-500/10 text-red-500 hover:text-red-600 transition-colors cursor-pointer border-none font-medium"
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
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--accent-color)]/15 text-[var(--accent-color)] border border-[var(--accent-color)]/30 select-none">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] animate-pulse" />
                <span>Сейчас открыта</span>
              </span>
            )}
            {badge === 'active' && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 select-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>{countdown?.label || 'В пути'}</span>
              </span>
            )}
            {badge === 'upcoming' && (
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border select-none"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--ta) 12%, transparent)',
                  color: 'var(--tad)',
                  borderColor: 'color-mix(in srgb, var(--ta) 30%, transparent)',
                }}
              >
                <Plane className="w-3 h-3" />
                <span>{countdown?.label || 'Скоро'}</span>
              </span>
            )}
            {badge === 'past' && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--highlight-bg)] text-[var(--text-muted)] border border-[var(--border-color)] select-none">
                <span>Завершена</span>
              </span>
            )}

            {(isOfflineReady || trip.meta.isLocked || trip.meta.hasPin) && (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]/75">
                {isOfflineReady && (
                  <span
                    className="inline-flex items-center"
                    title="Путеводитель сохранён — доступен без интернета"
                  >
                    <CloudOff className="w-3.5 h-3.5" strokeWidth={1.9} />
                  </span>
                )}
                {trip.meta.isLocked && (
                  <span
                    className="inline-flex items-center"
                    title="Поездка закрыта для новых участников"
                  >
                    <Lock className="w-3.5 h-3.5" strokeWidth={1.9} />
                  </span>
                )}
                {trip.meta.hasPin && (
                  <span
                    className="inline-flex items-center"
                    title="Защищено PIN-кодом"
                  >
                    <KeyRound className="w-3.5 h-3.5" strokeWidth={1.9} />
                  </span>
                )}
              </span>
            )}
          </div>
        </div>

        {/* Заголовок Literata + Формула метаданных на всю ширину карточки */}
        <div className="mt-2.5 min-w-0">
          <h3 className="font-serif text-xl md:text-2xl font-bold text-[var(--text-color)] tracking-tight leading-snug truncate">
            {displayTitle}
          </h3>

          {hasMetaFormula ? (
            <p className="mt-1 text-xs font-medium text-[var(--text-muted)] tabular-nums truncate">
              {tripDates && <span className="text-[var(--text-color)]/90">{tripDates}</span>}
              {tripDates && durationDays && (
                <span className="opacity-40 mx-1.5" aria-hidden="true">
                  ·
                </span>
              )}
              {durationDays && <span>{formatTripDuration(durationDays, true)}</span>}
              {(tripDates || durationDays) && routeCount > 0 && (
                <span className="opacity-40 mx-1.5" aria-hidden="true">
                  ·
                </span>
              )}
              {routeCount > 0 && <span>{formatRoutePointsCount(routeCount, true)}</span>}
            </p>
          ) : trip.meta.subtitle ? (
            <p className="mt-1 text-xs font-medium text-[var(--text-muted)] truncate">
              {trip.meta.subtitle}
            </p>
          ) : null}
        </div>

        {/* Связанная нить маршрута для компактной карточки */}
        {displayRouteNodes && displayRouteNodes.length > 0 && (
          <div className="mt-3.5 pt-3 border-t border-[var(--border-color)]/70 flex items-center gap-1.5 text-xs font-medium text-[var(--text-color)]/90 overflow-hidden">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: 'var(--ta)' }}
              aria-hidden="true"
            />
            {displayRouteNodes.map((city, idx) => {
              const isEndpoint = idx === 0 || idx === displayRouteNodes.length - 1;
              return (
                <React.Fragment key={`${city}-${idx}`}>
                  <span
                    className={`truncate ${
                      isEndpoint
                        ? 'font-semibold text-[var(--text-color)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                    title={city}
                  >
                    {city}
                  </span>
                  {idx < displayRouteNodes.length - 1 && (
                    <span
                      className="h-px flex-1 min-w-[10px] bg-[var(--border-color)]"
                      aria-hidden="true"
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Тонкий прогресс-бар с подписью */}
        <div
          className="mt-auto pt-3.5 flex items-center gap-2.5"
          title={`Прочитано ${clampedPercent}%`}
        >
          <div className="flex-1 h-1 rounded-full bg-[var(--highlight-bg)] overflow-hidden">
            <div
              className="h-full w-full origin-left transition-transform rounded-full"
              style={{
                transform: `scaleX(${clampedPercent / 100})`,
                backgroundColor: 'var(--ta)',
              }}
            />
          </div>
          <span className="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
            {clampedPercent}%
          </span>
        </div>
      </div>

      {/* Заземлённый подвал действий Библиотеки */}
      <div className="relative px-4 md:px-5 py-2.5 rounded-b-[inherit] bg-[var(--highlight-bg)]/45 border-t border-[var(--border-color)]/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onShare(trip); }}
            className="w-8 h-8 rounded-full bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] flex items-center justify-center transition-colors border border-[var(--border-color)] cursor-pointer shrink-0"
            title="Поделиться поездкой"
            aria-label="Поделиться поездкой"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpenNotes(trip.tripCode); }}
            className="h-8 px-3 rounded-full bg-[var(--surface-color)] hover:bg-[var(--highlight-bg)] text-[var(--text-muted)] hover:text-[var(--text-color)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors border border-[var(--border-color)] cursor-pointer shrink-0"
            title="Открыть заметки"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Заметки</span>
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen(trip.tripCode); }}
          style={{ background: 'var(--tad)' }}
          className="h-8 px-3.5 rounded-full text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer shrink-0"
        >
          <span>{isCurrent ? 'Читать' : 'Открыть'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </motion.div>
  );
});


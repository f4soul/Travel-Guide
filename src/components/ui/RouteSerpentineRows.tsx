import React from 'react';
import { CornerDownLeft, CornerDownRight } from 'lucide-react';
import { MobileRouteNode } from '../../lib/tripInfo';

export interface RouteSerpentineRowsProps {
  rows: MobileRouteNode[][];
  routeCount: number;
  keyPrefix: string;
  /** 'compact' — чипы 24px (h-6) с межстрочным интервалом 10px (gap-2.5); 'desktop' — чипы 28px (h-7) с интервалом 12px (gap-3) */
  size?: 'compact' | 'desktop';
  className?: string;
}

/**
 * Рендерит строки маршрута со спокойной нейтральной нитью-распоркой внутри каждого ряда
 * и векторными микро-стрелками переноса строки (CornerDownLeft ↲ в конце ряда и
 * CornerDownRight ↳ в начале следующего ряда вместо промежуточного буллита).
 */
export const RouteSerpentineRows: React.FC<RouteSerpentineRowsProps> = ({
  rows,
  routeCount,
  keyPrefix,
  size = 'compact',
  className = '',
}) => {
  const isDesktop = size === 'desktop';
  const numRows = rows.length;

  if (numRows === 0) return null;

  return (
    <div
      className={`relative flex flex-col ${isDesktop ? 'gap-3' : 'gap-2.5'} w-full ${className}`}
    >
      {rows.map((row, rowIdx) => {
        const isFourColRow = row.length >= 4;
        const isDenseRow = isDesktop ? row.length >= 4 : row.length >= 3;
        const isSingleOrphanRow = row.length === 1 && routeCount > 1;
        const showRowThread = row.length > 1 || isSingleOrphanRow;

        return (
          <div
            key={`${keyPrefix}-row-${rowIdx}`}
            className={`relative flex items-center justify-between ${
              isFourColRow ? 'gap-1.5' : 'gap-2'
            } w-full`}
          >
            {/* Спокойная нейтральная нить-распорка внутри строки (не спорит с акцентными точками старта и финиша) */}
            {showRowThread && (
              <div
                aria-hidden="true"
                className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-px bg-[var(--border-color)] z-0 pointer-events-none"
              />
            )}

            {/* Если на последней строке остался 1 город — компактная плашка «Финиш» слева */}
            {isSingleOrphanRow && (
              <span className="relative z-10 inline-flex items-center pr-2 bg-[var(--surface-color)] text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] shrink-0 select-none">
                Финиш
              </span>
            )}

            {row.map((node, nodeIdx) => {
              const iconSizeClass = isDesktop ? 'w-3 h-3' : 'w-[11px] h-[11px]';
              const wrapsIn = rowIdx > 0 && nodeIdx === 0;
              const wrapsOut = rowIdx < numRows - 1 && nodeIdx === row.length - 1;

              return (
                <div
                  key={`${keyPrefix}-node-${node.index}-${node.city}`}
                  className={`relative z-10 inline-flex items-center ${
                    isDesktop
                      ? isDenseRow
                        ? 'gap-1 lg:gap-1.5 px-2 lg:px-2.5 h-7'
                        : 'gap-1.5 px-3 h-7'
                      : isDenseRow
                      ? 'gap-1 px-2 h-6'
                      : 'gap-1.5 px-2.5 h-6'
                  } rounded-full bg-[var(--bg-color)] border ${
                    node.isLast
                      ? 'border-[color-mix(in_srgb,var(--ta)_45%,var(--border-color))]'
                      : node.isFirst
                      ? 'border-[color-mix(in_srgb,var(--ta)_32%,var(--border-color))]'
                      : 'border-[var(--border-color)]'
                  } shadow-2xs min-w-0 max-w-full select-none box-border`}
                  title={node.city}
                >
                  {/* Входная стрелка переноса со строки выше (↳): для промежуточных точек заменяет серый буллит */}
                  {wrapsIn && (
                    <CornerDownRight
                      aria-hidden="true"
                      strokeWidth={2.25}
                      className={`${iconSizeClass} shrink-0 self-center opacity-85`}
                      style={{ color: 'var(--ta)' }}
                    />
                  )}

                  {/* Индикатор старта (бублик с дыркой), промежуточной точки (если нет входной стрелки ↳) или финиша (закрашенный буллит) */}
                  {node.isFirst ? (
                    <span
                      className="w-2 h-2 rounded-full border-[1.75px] shrink-0 self-center box-border"
                      style={{
                        borderColor: 'var(--ta)',
                        backgroundColor: 'var(--bg-color)',
                      }}
                    />
                  ) : node.isLast ? (
                    <span
                      className="w-2 h-2 rounded-full shrink-0 self-center"
                      style={{ backgroundColor: 'var(--ta)' }}
                    />
                  ) : !wrapsIn ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-muted)]/45 shrink-0 self-center" />
                  ) : null}

                  {/* Текстовая пара «номер + город» на единой базовой линии по центральной оси чипа */}
                  <span className="inline-flex items-baseline gap-1 min-w-0 self-center leading-none">
                    <span
                      className={`${
                        isDesktop
                          ? isFourColRow
                            ? 'text-[11px] lg:text-xs'
                          : 'text-xs'
                          : isFourColRow
                          ? 'text-[10px] lg:text-[11px]'
                          : 'text-[11px]'
                      } leading-none font-bold tabular-nums shrink-0`}
                      style={{
                        color: node.isFirst || node.isLast ? 'var(--ta)' : 'var(--text-muted)',
                      }}
                    >
                      {node.stepNum}
                    </span>

                    <span
                      className={`${
                        isDesktop
                          ? isFourColRow
                            ? 'text-xs lg:text-[13px]'
                            : 'text-[13px]'
                          : isFourColRow
                          ? 'text-[11px] lg:text-xs'
                          : 'text-xs'
                      } font-semibold text-[var(--text-color)] leading-none truncate`}
                    >
                      {node.city}
                    </span>
                  </span>

                  {/* Выходная стрелка переноса на следующую строку (↲) */}
                  {wrapsOut && (
                    <CornerDownLeft
                      aria-hidden="true"
                      strokeWidth={2.25}
                      className={`${iconSizeClass} shrink-0 self-center opacity-85`}
                      style={{ color: 'var(--ta)' }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

import React from 'react';
import { type LucideIcon } from 'lucide-react';

export interface PanelEmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Единый компонент пустого состояния (заглушки) для боковых панелей и списков:
 * — строгая вертикальная и горизонтальная центровка (flex-1 my-auto);
 * — единая иконка 44x44px (w-11 h-11, stroke 1.75, opacity-25);
 * — единая типографика заголовка (text-sm font-semibold tracking-tight text-[var(--text-color)])
 *   и описания (text-xs text-[var(--text-muted)]/85 leading-relaxed max-w-[240px]).
 */
export const PanelEmptyState: React.FC<PanelEmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={`flex-1 flex flex-col items-center justify-center text-center px-6 py-12 my-auto select-none ${className}`}
    >
      <Icon
        aria-hidden="true"
        strokeWidth={1.75}
        className="w-11 h-11 mb-3.5 text-[var(--text-muted)] opacity-25 shrink-0"
      />
      <p className="text-sm font-semibold tracking-tight text-[var(--text-color)] leading-snug m-0">
        {title}
      </p>
      {description && (
        <p className="text-xs font-normal text-[var(--text-muted)]/85 mt-1.5 max-w-[240px] leading-relaxed m-0">
          {description}
        </p>
      )}
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  );
};

import React, { useState, useRef } from 'react';
import { vibrate } from '../../lib/haptics';

export interface CompassLoaderProps {
  /** Size in pixels or preset 'sm' (18px), 'md' (32px), 'lg' (48px), 'xl' (64px) */
  size?: 'sm' | 'md' | 'lg' | 'xl' | number;
  className?: string;
  showTicks?: boolean;
  isStatic?: boolean;
  spinOnClick?: boolean;
  onClick?: () => void;
}

export const CompassLoader: React.FC<CompassLoaderProps> = ({
  size = 'md',
  className = '',
  showTicks,
  isStatic = false,
  spinOnClick = false,
  onClick,
}) => {
  const [isClickSpinning, setIsClickSpinning] = useState(false);
  const timerRef = useRef<number | null>(null);

  let dimension = 32;
  if (typeof size === 'number') {
    dimension = size;
  } else {
    switch (size) {
      case 'sm':
        dimension = 18;
        break;
      case 'md':
        dimension = 32;
        break;
      case 'lg':
        dimension = 48;
        break;
      case 'xl':
        dimension = 64;
        break;
    }
  }

  const shouldShowTicks = showTicks !== undefined ? showTicks : dimension >= 26;
  const isCompact = dimension <= 22;

  const handleClick = () => {
    if (spinOnClick) {
      vibrate(10);
      setIsClickSpinning(false);
      requestAnimationFrame(() => {
        setIsClickSpinning(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          setIsClickSpinning(false);
        }, 1600);
      });
    }
    if (onClick) {
      onClick();
    }
  };

  return (
    <div
      role={isStatic ? "img" : "status"}
      aria-label={isStatic ? "Компас Nomadic" : "Загрузка"}
      onClick={handleClick}
      style={{ width: dimension, height: dimension }}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${
        spinOnClick ? 'cursor-pointer' : ''
      } ${className}`}
    >
      {/* 1. Статичный циферблат и деления */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
      >
        {/* Внешний кант */}
        <circle
          cx="24"
          cy="24"
          r="21.5"
          stroke="var(--border-color)"
          strokeWidth={isCompact ? '2' : '1.25'}
          className="opacity-70"
        />

        {shouldShowTicks && (
          <>
            {/* Северная риска: аккуратный акцентный маркер внутри ободка */}
            <line
              x1="24"
              y1="3"
              x2="24"
              y2={dimension >= 32 ? "7" : "6.5"}
              stroke="var(--accent-color)"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Юг, Запад, Восток: деликатные внутренние насечки */}
            <g stroke="var(--text-muted)" strokeWidth="1.5" strokeLinecap="round" className="opacity-50">
              <line x1="24" y1={dimension >= 32 ? "41" : "41.5"} x2="24" y2="45" />
              <line x1="3" y1="24" x2={dimension >= 32 ? "7" : "6.5"} y2="24" />
              <line x1={dimension >= 32 ? "41" : "41.5"} y1="24" x2="45" y2="24" />
            </g>

            {/* Диагональные засечки (45°) — тонкие микро-штрихи для размеров от 32px */}
            {dimension >= 32 && (
  <g stroke="var(--text-muted)" strokeWidth="1" strokeLinecap="round" className="opacity-25">
    <line x1="8.8" y1="8.8" x2="10.2" y2="10.2" />
    <line x1="39.2" y1="8.8" x2="37.8" y2="10.2" />
    <line x1="8.8" y1="39.2" x2="10.2" y2="37.8" />
    <line x1="39.2" y1="39.2" x2="37.8" y2="37.8" />
  </g>
)}
          </>
        )}
      </svg>

      {/* 2. Вращающаяся стрелка */}
      <svg
        className={`w-full h-full transform-gpu ${
          isClickSpinning
            ? 'animate-compass-click'
            : isStatic
            ? ''
            : 'animate-compass'
        }`}
        style={{ transformOrigin: '50% 50%' }}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
      >
        <g>
          {/* Северная стрелка (Акцентная) */}
          <polygon
            points={isCompact ? "24,5.5 28.5,24 24,21 19.5,24" : "24,5.5 28,24 24,21.5 20,24"}
            fill="var(--accent-color)"
          />
          {/* Светотеневая фаска на правой грани севера */}
          <polygon
            points={isCompact ? "24,5.5 28.5,24 24,21" : "24,5.5 28,24 24,21.5"}
            fill="black"
            className="opacity-15"
          />

          {/* Южная стрелка (Сдержанная темная) */}
          <polygon
            points={isCompact ? "24,42.5 28.5,24 24,21 19.5,24" : "24,42.5 28,24 24,21.5 20,24"}
            fill="var(--border-color)"
            className="opacity-75"
          />
          {/* Теневая фаска на правой грани юга */}
          <polygon
            points={isCompact ? "24,42.5 28.5,24 24,21" : "24,42.5 28,24 24,21.5"}
            fill="black"
            className="opacity-25"
          />

          {/* Центральный пин: аккуратная ось без избыточных слоев */}
          <circle
            cx="24"
            cy="24"
            r={isCompact ? 2 : 2.5}
            fill="var(--surface-color)"
            stroke="var(--accent-color)"
            strokeWidth={isCompact ? "1.5" : "1.75"}
          />
          {!isCompact && (
            <circle
              cx="24"
              cy="24"
              r="0.9"
              fill="var(--accent-color)"
            />
          )}
        </g>
      </svg>
    </div>
  );
};
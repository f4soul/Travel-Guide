import React, { useState, useRef } from 'react';
import { vibrate } from '../../lib/haptics';

export interface CompassLoaderProps {
  /** Size in pixels or preset 'sm' (18px), 'md' (32px), 'lg' (48px), 'xl' (64px) */
  size?: 'sm' | 'md' | 'lg' | 'xl' | number;
  /** Custom className for the container */
  className?: string;
  /** Whether to show cardinal tick marks (N, S, E, W) */
  showTicks?: boolean;
  /** If true, renders a static compass logo (needle points north) */
  isStatic?: boolean;
  /** If true, clicking triggers a one-shot physical needle spin with haptics */
  spinOnClick?: boolean;
  /** Optional click handler */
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

  const shouldShowTicks = showTicks !== undefined ? showTicks : dimension >= 28;
  const isCompact = dimension <= 22;

  const handleClick = () => {
    if (spinOnClick) {
      vibrate(10);
      setIsClickSpinning(false);
      // Force restart animation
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
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${spinOnClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {/* Compass rim and cardinal points */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
      >
        {/* Outer Ring */}
        <circle
          cx="24"
          cy="24"
          r="21"
          stroke="var(--border-color)"
          strokeWidth={isCompact ? '2.5' : '1.75'}
          className="opacity-80"
        />

        {/* Cardinal Ticks (N, S, E, W) */}
        {shouldShowTicks && (
          <>
            <line x1="24" y1="3" x2="24" y2="7" stroke="var(--text-muted)" strokeWidth="1.75" strokeLinecap="round" className="opacity-70" />
            <line x1="24" y1="41" x2="24" y2="45" stroke="var(--text-muted)" strokeWidth="1.75" strokeLinecap="round" className="opacity-70" />
            <line x1="3" y1="24" x2="7" y2="24" stroke="var(--text-muted)" strokeWidth="1.75" strokeLinecap="round" className="opacity-70" />
            <line x1="41" y1="24" x2="45" y2="24" stroke="var(--text-muted)" strokeWidth="1.75" strokeLinecap="round" className="opacity-70" />
          </>
        )}
      </svg>

      {/* Compass Needle (Static points north, click spins with physics, loader loops) */}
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
          {/* North Pointer (Terracotta / Accent) */}
          <polygon
            points={isCompact ? "24,6 29,24 24,21 19,24" : "24,6 28.5,24 24,21.5 19.5,24"}
            fill="var(--accent-color)"
          />

          {/* South Pointer (Muted / Subtle Silver) */}
          <polygon
            points={isCompact ? "24,42 29,24 24,21 19,24" : "24,42 28.5,24 24,21.5 19.5,24"}
            fill="var(--border-color)"
            className="dark:opacity-80"
          />

          {/* Center Pin */}
          <circle
            cx="24"
            cy="24"
            r={isCompact ? 2 : 2.75}
            fill="var(--surface-color)"
            stroke="var(--accent-color)"
            strokeWidth={isCompact ? "1.5" : "2"}
          />
        </g>
      </svg>
    </div>
  );
};

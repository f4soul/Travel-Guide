import { useState, useEffect } from 'react';

export const useIsDesktop = (): boolean => {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mediaQuery = window.matchMedia('(min-width: 768px)');

    const handleChange = (e: MediaQueryListEvent) => {
      setIsDesktop(e.matches);
    };

    // Ensure state matches current media query status on mount
    setIsDesktop(mediaQuery.matches);

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    } else {
      // Safari < 14 fallback
      mediaQuery.addListener(handleChange);
      return () => mediaQuery.removeListener(handleChange);
    }
  }, []);

  return isDesktop;
};

export type MinimapMode = 'mobile-pill' | 'desktop-rail';

export const useMinimapMode = (): MinimapMode => {
  const [mode, setMode] = useState<MinimapMode>(() => {
    if (typeof window === 'undefined') return 'desktop-rail';
    const isWide = window.innerWidth >= 1024;
    const isLandscapeTablet = window.innerWidth >= 768 && window.innerWidth > window.innerHeight;
    return isWide || isLandscapeTablet ? 'desktop-rail' : 'mobile-pill';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const checkMode = () => {
      const isWide = window.innerWidth >= 1024;
      const isLandscapeTablet = window.innerWidth >= 768 && window.innerWidth > window.innerHeight;
      const nextMode: MinimapMode = isWide || isLandscapeTablet ? 'desktop-rail' : 'mobile-pill';
      setMode(nextMode);
    };

    checkMode();
    window.addEventListener('resize', checkMode);
    window.addEventListener('orientationchange', checkMode);
    return () => {
      window.removeEventListener('resize', checkMode);
      window.removeEventListener('orientationchange', checkMode);
    };
  }, []);

  return mode;
};

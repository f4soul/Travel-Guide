import { useEffect, useRef } from 'react';
import { useUiStore } from '../store/useUiStore';
import { vibrate } from '../lib/haptics';
import { useIsDesktop } from './useIsDesktop';

export const useMobileGestures = () => {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    // Only apply gestures on mobile screens
    if (isDesktop) return;

    const handleTouchStart = (e: TouchEvent) => {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current) return;

      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;

      const deltaX = touchEndX - touchStartRef.current.x;
      const deltaY = touchEndY - touchStartRef.current.y;

      // Thresholds for gestures
      const minDistance = 50;
      const edgeThreshold = 30; // Max distance from left edge to start edge swipe

      // Determine horizontal vs vertical swipe
      if (Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
        // Horizontal Swipe
        if (Math.abs(deltaX) > minDistance) {
          if (deltaX > 0) {
            // Swipe Right
            if (touchStartRef.current.x < edgeThreshold) {
              // Edge swipe right: Open TOC if no panel is open
              if (!useUiStore.getState().activePanel) {
                useUiStore.getState().setActivePanel('toc');
              }
            } else if (
              useUiStore.getState().activePanel === 'notes' && 
              useUiStore.getState().activeNoteSection !== null
            ) {
              // Swipe right inside a note thread to go back to notes list
              vibrate(10);
              useUiStore.getState().openNotesList();
            }
          }
        }
      } else if (Math.abs(deltaY) > Math.abs(deltaX) * 1.5) {
        // Vertical Swipe (Bottom Sheet)
        if (deltaY > minDistance * 1.5) {
          // Swipe Down: Close active panel (only if not scrolling inside panel-content-scroll)
          const target = e.target as HTMLElement;
          const scrollable = target.closest('.panel-content-scroll');
          if (scrollable) {
            if (scrollable.scrollTop <= 0) {
              useUiStore.getState().closePanel();
            }
          } else {
            useUiStore.getState().closePanel();
          }
        }
      }

      touchStartRef.current = null;
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isDesktop]);
};

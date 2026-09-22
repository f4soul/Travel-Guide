import { useEffect, useRef } from 'react';
import { useUiStore } from '../store/useUiStore';
import { vibrate } from '../lib/haptics';
import { useIsDesktop } from './useIsDesktop';

export const useMobileGestures = () => {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const isMultiTouchRef = useRef(false);
  const notesSwipeConsumedRef = useRef(false);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    // Only apply gestures on mobile screens
    if (isDesktop) return;

    const handleTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-no-swipe="true"]')) {
        return;
      }

      if (e.touches.length > 1) {
        isMultiTouchRef.current = true;
        touchStartRef.current = null;
        notesSwipeConsumedRef.current = false;
        return;
      }
      isMultiTouchRef.current = false;
      notesSwipeConsumedRef.current = false;
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        isMultiTouchRef.current = true;
        touchStartRef.current = null;
        notesSwipeConsumedRef.current = false;
        return;
      }

      // Early swipe-right trigger inside notes thread without waiting for touchend
      if (touchStartRef.current && !notesSwipeConsumedRef.current && e.touches.length === 1) {
        const dx = e.touches[0].clientX - touchStartRef.current.x;
        const dy = e.touches[0].clientY - touchStartRef.current.y;

        if (dx > 64 && dx > Math.abs(dy) * 1.4) {
          const uiState = useUiStore.getState();
          if (uiState.activePanel === 'notes' && uiState.activeNoteSection !== null) {
            notesSwipeConsumedRef.current = true;
            vibrate(10);
            uiState.openNotesList();
          }
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (isMultiTouchRef.current) {
        isMultiTouchRef.current = false;
        return;
      }
      if (!touchStartRef.current) return;

      const target = e.target as HTMLElement;
      // Ignore gestures originating from specific elements (like Maps)
      if (target.closest('[data-no-swipe="true"]')) {
        touchStartRef.current = null;
        return;
      }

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
    document.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isDesktop]);
};

import { useEffect, useRef } from 'react';
import { useUiStore } from '../store/useUiStore';
import { useIsDesktop } from './useIsDesktop';

export const useMobileGestures = () => {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const isMultiTouchRef = useRef(false);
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
        return;
      }
      isMultiTouchRef.current = false;
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        isMultiTouchRef.current = true;
        touchStartRef.current = null;
        return;
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      // Открыта модалка/диалог (Modal, ConfirmDialog, ImageLightbox): жесты панели не действуют —
      // иначе свайп вниз по диалогу закрывает SidePanel из-под него
      if (document.querySelector('[data-modal-layer="true"]')) {
        touchStartRef.current = null;
        return;
      }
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

      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);
      const horizontal = absX > absY; // Dominant axis

      if (horizontal && absX > minDistance) {
        // Horizontal Swipe
        if (deltaX > 0 && touchStartRef.current.x < edgeThreshold) {
          // Edge swipe right: Open TOC if no panel is open
          const ui = useUiStore.getState();
          if (!ui.activePanel) {
            ui.setActivePanel('toc');
          }
        }
      } else if (!horizontal && deltaY > minDistance * 1.5) {
        // Vertical Swipe (Bottom Sheet) - only when not in notes thread
        const ui = useUiStore.getState();
        const inNotesThread = ui.activePanel === 'notes' && ui.activeNoteSection !== null;
        if (inNotesThread) {
          touchStartRef.current = null;
          return;
        }

        // Swipe Down: Close active panel (only if not scrolling inside panel-content-scroll or note-textarea-scroll)
        const scrollable = target.closest('.panel-content-scroll, .note-textarea-scroll');
        if (scrollable) {
          if (scrollable.scrollTop <= 0) {
            ui.closePanel();
          }
        } else {
          ui.closePanel();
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

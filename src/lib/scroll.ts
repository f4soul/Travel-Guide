let lastNavigatedElement: HTMLElement | null = null;
let lastNavigatedTime = 0;
let cancelPendingArrival: (() => void) | null = null;

export const getLastNavigatedElement = (): HTMLElement | null => {
  if (
    lastNavigatedElement &&
    Date.now() - lastNavigatedTime < 12000 &&
    typeof document !== 'undefined' &&
    document.body.contains(lastNavigatedElement)
  ) {
    return lastNavigatedElement;
  }
  return null;
};

const setLastNavigatedElement = (el: HTMLElement | null) => {
  lastNavigatedElement = el;
  lastNavigatedTime = el ? Date.now() : 0;
};

/**
 * Triggers an eye-catching, smooth pulse highlight on the target element once it has arrived in view.
 */
const triggerHighlight = (el: HTMLElement | null) => {
  if (!el || typeof document === 'undefined' || !document.body.contains(el)) return;

  // Clear any existing active highlights in the document
  document.querySelectorAll('.target-highlight').forEach((node) => {
    node.classList.remove('target-highlight');
  });

  // Force reflow to ensure the CSS keyframe animation restarts reliably
  // eslint-disable-next-line @typescript-eslint/no-meaningless-void-operator
  void el.offsetWidth;
  el.classList.add('target-highlight');

  setTimeout(() => {
    if (el && document.body.contains(el)) {
      el.classList.remove('target-highlight');
    }
  }, 3200);
};

export const escapeAttrValue = (val: string): string => {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(val);
  }
  return val.replace(/["\\]/g, '\\$&');
};

export const scrollToAndHighlight = (
  target: string | HTMLElement,
  offset = 120,
  forceInstant = false
) => {
  // Cancel any pending scroll arrival listeners from previous navigations
  if (cancelPendingArrival) {
    cancelPendingArrival();
    cancelPendingArrival = null;
  }

  // Small delay to allow panels to close before calculating layout and scrolling
  setTimeout(() => {
    let el: HTMLElement | null = null;
    
    if (typeof target === 'string') {
      const escaped = escapeAttrValue(target);
      try {
        el = document.getElementById(target) 
          || (document.querySelector(`[data-flat-id="${escaped}"]`) as HTMLElement | null)
          || (document.querySelector(`[data-legacy-id="${escaped}"]`) as HTMLElement | null)
          || (document.querySelector(`[data-title="${escaped}"]`) as HTMLElement | null);
      } catch {
        el = document.getElementById(target);
      }
    } else {
      el = target;
      // Stale reference check
      if (!document.body.contains(el)) {
         return; // Can't scroll to a detached element
      }
    }

    if (!el) return;

    // Track as the last explicitly navigated target for scroll anchoring
    setLastNavigatedElement(el);

    // Recalculate because DOM might have shifted if a panel closed
    const rect = el.getBoundingClientRect();
    
    // Dynamically calculate the header height to properly account for safe-area-inset-top in PWA mode
    const header = document.querySelector('header');
    const headerHeight = header ? header.offsetHeight : offset;
    const actualOffset = headerHeight + 24; // Add 24px extra breathing room above the heading

    const isLocked = typeof document !== 'undefined' && document.body.classList.contains('mobile-modal-open');
    let currentScroll = window.scrollY || window.pageYOffset || 0;
    if (isLocked) {
      const parsedTop = document.body.style.top ? parseInt(document.body.style.top, 10) : NaN;
      if (!isNaN(parsedTop)) {
        currentScroll = Math.max(0, -parsedTop);
      }
    }

    const y = Math.max(0, rect.top + currentScroll - actualOffset);
    const distance = Math.abs(currentScroll - y);

    const notifyNavigation = (liveY: number) => {
      window.dispatchEvent(
        new CustomEvent('nomadic:navigated-to-section', {
          detail: { targetY: liveY, element: el },
        })
      );
    };

    // If the element is already right at the target scroll position (e.g. within 12px),
    // trigger highlight immediately without waiting for scroll events
    if (distance <= 12) {
      notifyNavigation(currentScroll);
      triggerHighlight(el);
      return;
    }

    const startY = currentScroll;
    const targetY = y;
    const scrollDistance = targetY - startY;

    if (forceInstant) {
      window.scrollTo({ top: targetY, behavior: 'auto' });
      notifyNavigation(targetY);
      requestAnimationFrame(() => {
        triggerHighlight(el);
      });
      return;
    }

    // Buttery-smooth 120Hz/60Hz programmatic flight:
    // Dynamically scales duration from 260ms (nearby) up to 450ms (cross-guide)
    const absDist = Math.abs(scrollDistance);
    const duration = Math.min(450, Math.max(260, 240 + Math.sqrt(absDist) * 2.8));
    const startTime = performance.now();

    let rafId: number | null = null;
    let isTerminated = false;

    // Cubic ease-out: rapid responsive start + silky feathered deceleration
    const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

    const cleanup = () => {
      window.removeEventListener('wheel', handleInterrupt);
      window.removeEventListener('touchstart', handleInterrupt);
      window.removeEventListener('keydown', handleInterrupt);
      cancelPendingArrival = null;
    };

    const handleInterrupt = () => {
      isTerminated = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      cleanup();
    };

    window.addEventListener('wheel', handleInterrupt, { passive: true });
    window.addEventListener('touchstart', handleInterrupt, { passive: true });
    window.addEventListener('keydown', handleInterrupt, { passive: true });

    const step = (now: number) => {
      if (isTerminated) return;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = easeOutCubic(progress);
      const currentPos = startY + scrollDistance * eased;

      window.scrollTo({ top: currentPos, behavior: 'auto' });
      notifyNavigation(currentPos);

      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        cleanup();
        window.scrollTo({ top: targetY, behavior: 'auto' });
        notifyNavigation(targetY);
        requestAnimationFrame(() => {
          triggerHighlight(el);
        });
      }
    };

    cancelPendingArrival = () => {
      isTerminated = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      cleanup();
    };

    rafId = requestAnimationFrame(step);
  }, 10);
};

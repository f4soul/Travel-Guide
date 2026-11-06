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

export const scrollToAndHighlight = (target: string | HTMLElement, offset = 120) => {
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

    const y = Math.max(0, rect.top + window.scrollY - actualOffset);
    const distance = Math.abs(window.scrollY - y);

    // If the element is already right at the target scroll position (e.g. within 12px),
    // trigger highlight immediately without waiting for scroll events
    if (distance <= 12) {
      triggerHighlight(el);
      return;
    }

    let hasTriggered = false;
    let isScrollingTimer: number | null = null;
    let fallbackTimer: number | null = null;
    let scrollListenerAttached = false;

    const cleanup = () => {
      window.removeEventListener('scrollend', handleArrival);
      if (scrollListenerAttached) {
        window.removeEventListener('scroll', handleScroll);
        scrollListenerAttached = false;
      }
      if (isScrollingTimer !== null) {
        clearTimeout(isScrollingTimer);
        isScrollingTimer = null;
      }
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      cancelPendingArrival = null;
    };

    const handleArrival = () => {
      if (hasTriggered) return;
      hasTriggered = true;
      cleanup();
      triggerHighlight(el);
    };

    const handleScroll = () => {
      // Check if we arrived geometrically near the offset
      const currentRect = el!.getBoundingClientRect();
      if (Math.abs(currentRect.top - actualOffset) <= 16) {
        handleArrival();
        return;
      }

      // Debounce: when scrolling events pause for 120ms, smooth scroll has completed
      if (isScrollingTimer !== null) {
        clearTimeout(isScrollingTimer);
      }
      isScrollingTimer = window.setTimeout(handleArrival, 120);
    };

    cancelPendingArrival = cleanup;

    // Initiate smooth scroll
    window.scrollTo({ top: y, behavior: 'smooth' });

    // 1. Standard modern browser scrollend event
    window.addEventListener('scrollend', handleArrival, { once: true });

    // 2. Debounced scroll listener for continuous progress detection
    scrollListenerAttached = true;
    window.addEventListener('scroll', handleScroll, { passive: true });

    // 3. Fallback timeout: smooth scrolling in browsers rarely takes > 1600ms
    fallbackTimer = window.setTimeout(handleArrival, 1800);
  }, 10);
};

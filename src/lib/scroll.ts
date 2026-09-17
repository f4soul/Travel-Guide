export const scrollToAndHighlight = (target: string | HTMLElement, offset = 120) => {
  // Small delay to allow panels to close before calculating layout and scrolling
  setTimeout(() => {
    let el: HTMLElement | null = null;
    
    if (typeof target === 'string') {
      el = document.getElementById(target) || (document.querySelector(`[data-legacy-id="${target}"]`) as HTMLElement | null);
    } else {
      el = target;
      // Stale reference check
      if (!document.body.contains(el)) {
         return; // Can't scroll to a detached element
      }
    }

    if (!el) return;

    // Recalculate because DOM might have shifted if a panel closed
    const rect = el.getBoundingClientRect();
    
    // Dynamically calculate the header height to properly account for safe-area-inset-top in PWA mode
    const header = document.querySelector('header');
    const headerHeight = header ? header.offsetHeight : offset;
    const actualOffset = headerHeight + 24; // Add 24px extra breathing room above the heading

    const y = rect.top + window.scrollY - actualOffset;
    window.scrollTo({ top: y, behavior: 'smooth' });

    let isScrolling: number | null = null;
    let lastScrollY = window.scrollY;

    const checkScrollEnd = () => {
      if (Math.abs(window.scrollY - lastScrollY) < 1) {
        // Scrolling has stopped
        window.removeEventListener('scroll', handleScroll);
        
        el!.classList.add('target-highlight');
        setTimeout(() => el!.classList.remove('target-highlight'), 2000);
      } else {
        lastScrollY = window.scrollY;
        isScrolling = window.setTimeout(checkScrollEnd, 100);
      }
    };

    const handleScroll = () => {
      if (isScrolling !== null) {
        clearTimeout(isScrolling);
      }
      isScrolling = window.setTimeout(checkScrollEnd, 100);
    };

    // Give the smooth scroll a tiny bit of time to start
    setTimeout(() => {
      window.addEventListener('scroll', handleScroll, { passive: true });
      // In case we are already there and no scroll event fires (or it finishes instantly):
      isScrolling = window.setTimeout(checkScrollEnd, 100);
    }, 50);
  }, 10);
};

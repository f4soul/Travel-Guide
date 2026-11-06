import { useEffect } from 'react';

let lockCount = 0;
let savedScrollY = 0;

const lockScroll = () => {
  if (typeof window === 'undefined') return;

  if (lockCount === 0) {
    savedScrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;

    // Prevent desktop layout shift when scrollbar vanishes
    const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollBarWidth > 0) {
      document.body.style.paddingRight = `${scrollBarWidth}px`;
    }

    // Bulletproof mobile/iOS body lock
    document.body.style.position = 'fixed';
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.classList.add('mobile-modal-open');
  }
  lockCount++;
};

const unlockScroll = () => {
  if (typeof window === 'undefined') return;

  if (lockCount > 0) {
    lockCount--;
    if (lockCount === 0) {
      const top = document.body.style.top;
      const scrollY = top ? parseInt(top, 10) * -1 : savedScrollY;

      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.left = '';
      document.body.style.right = '';
      document.body.style.width = '';
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
      document.documentElement.style.overflow = '';
      document.body.classList.remove('mobile-modal-open');

      window.scrollTo(0, scrollY);
    }
  }
};

export const resetScrollLockPosition = () => {
  savedScrollY = 0;
  if (typeof document !== 'undefined' && lockCount > 0) {
    document.body.style.top = '0px';
  }
};

export const useScrollLock = (isOpen: boolean) => {
  useEffect(() => {
    if (!isOpen) return;

    lockScroll();
    return () => {
      unlockScroll();
    };
  }, [isOpen]);
};


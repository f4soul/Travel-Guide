import { useEffect } from 'react';

let lockCount = 0;
let savedScrollY = 0;

export interface EffectiveScrollMetrics {
  scrollTop: number;
  docHeight: number;
  viewportHeight: number;
  maxScroll: number;
  fraction: number;
  isLocked: boolean;
}

/**
 * Возвращает истинные метрики прокрутки и высоты документа даже в момент,
 * когда body временно зафиксирован через `position: fixed` (`mobile-modal-open`).
 */
export const getEffectiveScrollMetrics = (): EffectiveScrollMetrics => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      scrollTop: 0,
      docHeight: 0,
      viewportHeight: 0,
      maxScroll: 0,
      fraction: 0,
      isLocked: false,
    };
  }

  const isLocked = document.body.classList.contains('mobile-modal-open');
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

  let scrollTop = 0;
  if (isLocked) {
    const bodyTop = document.body.style.top;
    const parsedTop = bodyTop ? parseInt(bodyTop, 10) : NaN;
    scrollTop = !isNaN(parsedTop) ? Math.max(0, -parsedTop) : Math.max(0, savedScrollY);
  } else {
    scrollTop =
      window.scrollY ||
      window.pageYOffset ||
      document.documentElement.scrollTop ||
      document.body.scrollTop ||
      0;
  }

  // Когда body в position: fixed, documentElement.scrollHeight схлопывается до innerHeight,
  // а реальная высота путеводителя остаётся в document.body.scrollHeight / offsetHeight.
  const docHeight = isLocked
    ? Math.max(
        document.body.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.scrollHeight
      )
    : Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
        document.body.offsetHeight
      );

  const maxScroll = Math.max(0, docHeight - viewportHeight);
  const fraction = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;

  return {
    scrollTop,
    docHeight,
    viewportHeight,
    maxScroll,
    fraction,
    isLocked,
  };
};

const lockScroll = () => {
  if (typeof window === 'undefined') return;

  if (lockCount === 0) {
    savedScrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;

    // Уведомляем слушатели прогресса до фиксации body, чтобы они мгновенно сохранили текущую позицию
    window.dispatchEvent(new CustomEvent('nomadic:scroll-locked', { detail: { scrollY: savedScrollY } }));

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

let resetPending = false;

const unlockScroll = () => {
  if (typeof window === 'undefined') return;

  if (lockCount > 0) {
    lockCount--;
    if (lockCount === 0) {
      const top = document.body.style.top;
      const scrollY = resetPending ? 0 : top ? parseInt(top, 10) * -1 : savedScrollY;
      resetPending = false;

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
      window.dispatchEvent(new CustomEvent('nomadic:scroll-unlocked', { detail: { scrollY } }));
      requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent('nomadic:scroll-unlocked', { detail: { scrollY } }));
      });

      // Самолечение (self-heal): защита от гонок размонтирования, когда count уже 0,
      // а блокирующие стили/класс физически остались на body (наблюдалось при
      // пересечении онбординга, шторок и модалок). Документ в таком состоянии
      // невозможно прокрутить вовсе — рельса и пилюля «умирают» вместе с ним.
      requestAnimationFrame(() => {
        if (lockCount === 0 && document.body.classList.contains('mobile-modal-open')) {
          document.body.style.position = '';
          document.body.style.top = '';
          document.body.style.left = '';
          document.body.style.right = '';
          document.body.style.width = '';
          document.body.style.overflow = '';
          document.body.style.paddingRight = '';
          document.documentElement.style.overflow = '';
          document.body.classList.remove('mobile-modal-open');
        }
      });
    }
  }
};

export const resetScrollLockPosition = () => {
  savedScrollY = 0;
  if (lockCount > 0) {
    resetPending = true;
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

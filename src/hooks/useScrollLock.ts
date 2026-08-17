import { useEffect } from 'react';
import { useIsDesktop } from './useIsDesktop';

export const useScrollLock = (isOpen: boolean) => {
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      if (!isDesktop) {
        document.body.classList.add('mobile-modal-open');
      }
    } else {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.classList.remove('mobile-modal-open');
    }
    
    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      document.body.classList.remove('mobile-modal-open');
    };
  }, [isOpen, isDesktop]);
};

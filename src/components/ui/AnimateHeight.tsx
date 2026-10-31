import React, { useRef, useState, useLayoutEffect, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { modalSpring } from '../../lib/motionPresets';

interface AnimateHeightProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Плавный контейнер изменения высоты контента (Accordion & Tab Height Pattern).
 * Автоматически отслеживает точную неискажённую высоту дочернего блока (offsetHeight)
 * и симметрично анимирует как уменьшение, так и увеличение высоты с пружиной modalSpring.
 * Внутренняя обёртка имеет position: relative, что позволяет использовать
 * AnimatePresence mode="popLayout" без вертикального наложения уходящего и приходящего табов.
 */
export const AnimateHeight: React.FC<AnimateHeightProps> = ({ children, className = '' }) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | 'auto'>('auto');
  const shouldAnimateRef = useRef(false);

  const measure = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    const h = el.offsetHeight;
    if (h > 0) {
      setHeight((prev) => {
        if (prev === h) return prev;
        if (prev !== 'auto') {
          shouldAnimateRef.current = true;
        }
        return h;
      });
    }
  }, []);

  // Синхронный замер перед отрисовкой кадра при любой смене дочернего дерева (табов/шагов)
  useLayoutEffect(() => {
    measure();
  });

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        measure();
      });
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [measure]);

  return (
    <motion.div
      initial={false}
      style={{ overflow: 'hidden' }}
      animate={{ height }}
      transition={shouldAnimateRef.current ? modalSpring : { duration: 0 }}
      className={className}
    >
      <div ref={contentRef} className="relative w-full">
        {children}
      </div>
    </motion.div>
  );
};

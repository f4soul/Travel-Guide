import { useEffect, useLayoutEffect, useRef } from 'react';
import { useUiStore } from '../store/useUiStore';
import { getLastNavigatedElement } from '../lib/scroll';

type ReadingAnchor =
  | { type: 'top' }
  | { type: 'element'; element: HTMLElement; initialOffset: number };

/**
 * Finds the DOM element or anchor point that best represents the user's current reading position.
 * Prioritizes:
 * 0. Top of document: if user is at or near the top (scrollY <= 25), anchor strictly to top so hero never jumps
 * 1. TripHero card: if user is reading within the hero header
 * 2. Active highlighted element from recent navigation
 * 3. Last explicitly navigated target via scrollToAndHighlight
 * 4. Active section heading
 * 5. Geometric viewport probe and visible markdown headings
 */
function findCurrentReadingAnchor(): ReadingAnchor | null {
  if (typeof document === 'undefined') return null;

  // Priority 0: If at or near the very top of the page, anchor strictly to the top of the document.
  // This completely prevents the top hero banner from being pushed under the sticky header when layout widths shift.
  if (window.scrollY <= 25) {
    return { type: 'top' };
  }

  const header = document.querySelector('header');
  const headerHeight = header ? header.offsetHeight : 64;

  // Priority 1: If TripHero is currently visible at the top
  const tripHero = (document.getElementById('trip-hero-section') ||
    document.querySelector('section[aria-label="Карточка поездки"]')) as HTMLElement | null;
  if (tripHero && document.body.contains(tripHero)) {
    const heroRect = tripHero.getBoundingClientRect();
    if (heroRect.bottom > headerHeight + 50 && heroRect.top < headerHeight + 100) {
      return { type: 'element', element: tripHero, initialOffset: heroRect.top };
    }
  }

  // Priority 2: Element currently holding target-highlight from an explicit navigation
  const highlighted = document.querySelector('.target-highlight') as HTMLElement | null;
  if (highlighted && document.body.contains(highlighted)) {
    const rect = highlighted.getBoundingClientRect();
    if (rect.bottom >= -200 && rect.top <= window.innerHeight + 200) {
      return { type: 'element', element: highlighted, initialOffset: rect.top };
    }
  }

  // Priority 3: User explicitly navigated to an element via scrollToAndHighlight within recent seconds
  const lastNav = getLastNavigatedElement();
  if (lastNav && document.body.contains(lastNav)) {
    const rect = lastNav.getBoundingClientRect();
    if (rect.bottom >= -200 && rect.top <= window.innerHeight + 200) {
      return { type: 'element', element: lastNav, initialOffset: rect.top };
    }
  }

  // Priority 4: Active Section heading tracked in useUiStore
  const activeId = useUiStore.getState().activeSectionId;
  if (activeId) {
    const activeEl = (document.getElementById(activeId) ||
      document.querySelector(`[data-legacy-id="${activeId}"]`)) as HTMLElement | null;
    if (activeEl && document.body.contains(activeEl)) {
      const rect = activeEl.getBoundingClientRect();
      if (rect.bottom >= headerHeight - 100 && rect.top <= window.innerHeight + 100) {
        return { type: 'element', element: activeEl, initialOffset: rect.top };
      }
    }
  }

  // Priority 5: Geometric probe at the top of the reading container
  const markdownBody = document.querySelector('.markdown-body') as HTMLElement | null;
  if (markdownBody) {
    const probeY = headerHeight + 50; // Just below sticky navigation

    const bodyRect = markdownBody.getBoundingClientRect();
    const probeX = Math.max(bodyRect.left + 30, Math.min(bodyRect.right - 30, (bodyRect.left + bodyRect.right) / 2));

    const hit = document.elementFromPoint(probeX, probeY) as HTMLElement | null;
    if (hit) {
      const block = hit.closest(
        '.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4, .markdown-body p, .markdown-body li, .markdown-body blockquote, .markdown-body table, .markdown-body pre, .markdown-body details'
      ) as HTMLElement | null;
      if (block && document.body.contains(block)) {
        return { type: 'element', element: block, initialOffset: block.getBoundingClientRect().top };
      }
    }

    // Priority 6: Scan visible headings in markdown-body
    const headings = Array.from(markdownBody.querySelectorAll('h1, h2, h3, h4')) as HTMLElement[];
    for (const h of headings) {
      const rect = h.getBoundingClientRect();
      if (rect.top >= headerHeight - 20 && rect.top <= window.innerHeight) {
        return { type: 'element', element: h, initialOffset: rect.top };
      }
    }

    for (let i = headings.length - 1; i >= 0; i--) {
      const rect = headings[i].getBoundingClientRect();
      if (rect.top < headerHeight - 20) {
        return { type: 'element', element: headings[i], initialOffset: rect.top };
      }
    }
  }

  return null;
}

type PendingCorrection =
  | { type: 'top'; initialScrollY: number }
  | { type: 'element'; element: HTMLElement; initialTop: number };

/**
 * Сохраняет позицию чтения при открытии/закрытии панели на lg+ (>= 1024px).
 * Push-лейаут: <main> мгновенно переключает padding-left между 100px и 460px
 * (без CSS-перехода — reflow документа выполняется ровно один раз).
 * Механика:
 *  1) Захват «якоря чтения» синхронно в момент set() в сторе (подписка Zustand),
 *     когда DOM ещё старый — геометрия снимается без forced reflow.
 *  2) После коммита React (padding уже новый), но до первой отрисовки кадра —
 *     один точный scrollBy, возвращающий якорь на исходную viewport-координату.
 */
export function useLayoutScrollAnchor() {
  const activePanel = useUiStore((s) => s.activePanel);
  const pendingRef = useRef<PendingCorrection | null>(null);
  const wasOpenRef = useRef<boolean>(useUiStore.getState().activePanel !== null);

  // 1) Захват якоря ДО изменения DOM
  useEffect(() => {
    const unsubscribe = useUiStore.subscribe((state) => {
      const isOpen = state.activePanel !== null;
      const wasOpen = wasOpenRef.current;
      wasOpenRef.current = isOpen;
      if (wasOpen === isOpen) return; // не переход open/close — пропускаем
      if (typeof window === 'undefined') return;
      // Push-лейаут и сдвиг padding существуют только на >= 1024px
      if (!window.matchMedia('(min-width: 1024px)').matches) return;

      // Подавляем нативное scroll anchoring ровно на кадр перехода,
      // чтобы браузер не задвоил компенсацию с нашей одноразовой.
      document.documentElement.style.overflowAnchor = 'none';

      const anchor = findCurrentReadingAnchor();
      if (!anchor) {
        pendingRef.current = null;
        return;
      }
      pendingRef.current = anchor.type === 'top'
        ? { type: 'top', initialScrollY: window.scrollY }
        : { type: 'element', element: anchor.element, initialTop: anchor.initialOffset };
    });
    return unsubscribe;
  }, []);

  // 2) Одноразовая коррекция: после коммита, но до отрисовки кадра
  useLayoutEffect(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    // Сразу возвращаем нативное scroll anchoring (дальше оно работает как раньше)
    document.documentElement.style.overflowAnchor = '';

    if (!pending) return;

    if (pending.type === 'top') {
      // Читатель был у верха страницы (scrollY 0–25): возвращаем точный исходный
      // отступ, чтобы hero-карточка не «уезжала» под липкий хедер.
      if (window.scrollY !== pending.initialScrollY) {
        window.scrollTo(0, pending.initialScrollY);
      }
      return;
    }

    const { element, initialTop } = pending;
    if (!document.body.contains(element)) return; // узел исчез — корректировать нечего
    const delta = element.getBoundingClientRect().top - initialTop;
    if (Math.abs(delta) >= 1) {
      window.scrollBy(0, delta);
    }
  }, [activePanel]);
}

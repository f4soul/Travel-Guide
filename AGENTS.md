# Инструкции для ИИ-агентов (AGENTS.md)

Обязательное руководство для моделей и разработчиков перед внесением изменений (строгий лимит размера файла: ≤ 14 КБ).

## О проекте
**"Nomadic"** — PWA-платформа для самостоятельных путешественников с совместным чтением путеводителей (Markdown), созданием заметок и закладок в реальном времени.

**Стек технологий:**
- **React 19** + **Vite** + **TypeScript**
- **Framer Motion** (`framer-motion`) — пружинные анимации, плавающие элементы, модальные оверлеи.
- **Tailwind CSS** (v4) с CSS-переменными для динамической темы (светлая/тёмная).
- **Zustand** — стейт-менеджмент (`useAppStore`, `useDataStore`, `useUiStore`, `useLibraryStore`).
- **Firebase** (Firestore + Anonymous Auth) — БД и авторизация.
- **Marked + DOMPurify + html-react-parser** — безопасный рендеринг Markdown (`trips/{tripCode}/guideContent`).
- **Vite PWA Plugin** — офлайн-режим и манифест; **lucide-react** — иконки.

---

## Архитектура UI и модальных окон (Monolithic Spring Pattern)

Все модальные окна (`Modal.tsx`), диалоги (`ConfirmDialog.tsx`), системные промпты (`GeolocationPermissionPrompt.tsx`) и лайтбоксы (`ImageLightbox.tsx`) следуют **Monolithic Spring Pattern**:

### 1. Движок доступности (`@headlessui/react` + `framer-motion`)
- Все модалки строятся на базе `@headlessui/react` (`Dialog`, `DialogPanel`, `DialogTitle`, `Description` с `static` и `open={isOpen}`) внутри `<AnimatePresence>`.
- **Запрещено** использовать «сырой» `createPortal` или ручные `fixed`-оверлеи без фокус-трапа, `Escape`, `useScrollLock(isOpen)` и ARIA-атрибутов.

### 2. Монолитная панель, запрет `layout` и `AnimateHeight`
- Внутри `<DialogPanel as={Fragment}>` рендерится **ровно ОДИН корневой `<motion.div>`** (`rounded-t-[2rem] sm:rounded-[2rem]`, `max-h-[90dvh] sm:max-h-[88vh]`, `overflow-hidden`, `flex flex-col`, `antialiased`). Двойные карточки запрещены.
- **КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО** добавлять проп `layout` на корневой `<motion.div>` модальной карточки.
- **Двустороннее плавное изменение высоты (`src/components/ui/AnimateHeight.tsx`):**
  - Измеряет `offsetHeight` в `useLayoutEffect` и `ResizeObserver`. Первое измерение (`prev === 'auto'`) применяется мгновенно (`duration: 0`), а пружина `modalSpring` включается (`shouldAnimateRef.current = true`) только при последующих изменениях высоты.
  - Модалки с табами (`AddTripModal`) сбрасывают активный таб синхронно во время рендера при `isOpen: false -> true`.
  - Переключение вкладок внутри `<AnimateHeight>` использует `<AnimatePresence mode="popLayout" initial={false}>` с чистой анимацией `opacity` (`0 -> 1 -> 0`) без `scale`.

### 3. Скролл и адаптивность (Mobile Bottom Sheet ↔ Desktop Centered Card)
- На внешнем `fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none` контейнере **запрещён** `overflow-y-auto`. Скролл делегируется внутреннему блоку (`flex-1 overflow-y-auto min-h-0 overscroll-contain`).
- На мобильных окна открываются шторкой снизу (`items-end sm:items-center`), на десктопе — по центру. Безопасные зоны iOS: `pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]` (без футера) и `pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)] sm:pb-4` (с футером).

### 4. Пресеты анимаций (`src/lib/motionPresets.ts`) и Retina-типографика
Все анимации централизованы в `src/lib/motionPresets.ts` (хардкод литералов запрещён):
- **`backdropFade`:** `opacity: 0 -> 1 -> 0` (`duration: 0.2, ease: 'easeOut'`), `backdrop-blur-sm`.
- **`modalPanel` / `screenOverlay` / `cardItem` (без дробного `scale`):** чистая трансляция `y` + `opacity` без `scale: 0.98/0.99`, что гарантирует рендеринг глифов 1:1 без скачка хинтинга.
- **`panelSectionFade`:** кроссфейд шапки и контента `SidePanel` (`opacity: 0 -> 1`, `y: 4 -> 0`, `160ms easeOut`).
- **`popoverTop` / `popoverBottom` / `bannerTop` / `selectList`:** пружина `stiffness: 450–500, damping: 32–35`.
- **Retina & HiDPI Typography Standard (`index.html` + `src/index.css`):**
  - В `index.html` подключены вариативные Google Fonts **Inter** (`wght@400..700`) и **Literata** (`opsz,wght`).
  - На `body` заданы `font-optical-sizing: auto; font-synthesis: none; text-rendering: optimizeLegibility;`.
  - Сглаживание адаптивно: на 1x дисплеях в светлой теме — `subpixel-antialiased` (резкий ClearType), а на `@media (-webkit-min-device-pixel-ratio: 2), (min-resolution: 192dpi)` и в `.dark` — `-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;`.
  - На статичных контейнерах с текстом (`LibraryScreen`, `TripPassportCard`, `App`) запрещено постоянно удерживать `will-change-[transform,opacity]`, чтобы GPU не превращал векторный текст в размытый битмап.

### 5. Диалог подтверждения (`ConfirmDialog.tsx`) и `SegmentedTabs.tsx`
- **`ConfirmDialog.tsx`** (`z-[600]`): монолитная карточка `max-w-sm rounded-t-[2rem] sm:rounded-[2.5rem]`, центрированный бейдж `w-12 h-12 rounded-2xl mb-4 self-center` (`'danger' | 'warning' | 'info'`), кнопки `h-[42px]`, `initialFocus={cancelButtonRef}`, защита через `useSafeModalClose`.
- **`SegmentedTabs.tsx`:** измерение через `offsetLeft`/`offsetTop`/`offsetWidth`/`offsetHeight` с `ResizeObserver`. При маунте пилюля встаёт мгновенно (`duration: 0`), пружина `segmentedSpring` включается только при смене вкладки. Для 3+ вкладок — `flex-auto`.

### 6. Журнальная обложка путеводителя (`TripHero.tsx`) — Editorial + Expedition
Гибрид `01 Editorial + 02 Expedition Route`:
1. Верхняя строка шапки: крупный заголовок **Literata** слева и календарный статус по датам (`В пути`, `Скоро`, `Завершена`) справа, с мягким радиальным свечением (`--ta`, `blur-3xl`).
2. Формула масштаба на всю ширину (`formatTripDates · N дней · M точек маршрута`).
3. Связанный трек маршрута с узлами этапов (`01 · Старт`, `02..N`, `Финиш`), единым выравниванием по базовой линии (`items-baseline` с точками `w-2 h-2 self-center`) и соединительной линией на `sm:`.
4. Однострочный заземлённый футер (`bg-[var(--highlight-bg)]/55`, `flex-nowrap`): время чтения `~N мин`, трек прогресса с `%` и акцентная пилюля «Продолжить с N% →».

### 7. Рельса-навигатор (`MiniMap.tsx`)
- В `opacity: 0` имеет `pointer-events: none`; интерактив только у `.visible` / `.active`.
- На `< 768px` скраббинг через пилюлю `% ⇅`; на десктопе клик по маркеру вызывает `vibrate(8)` + `scrollToAndHighlight(id, 120)`.
- Прогресс обновляется через `transform: scaleX()` с `origin-left` без `transition`.

### 8. Боковая панель (`SidePanel.tsx`), Карта (`MapPanel.tsx`) и навигация (`BottomNav.tsx`)
- **Ширина `SidePanel`:** `< 768px` — `100vw` (шторка снизу, для карты `.is-map` — `100dvh`); `768–1023px` — `360px` (оверлей); `1024–1399px` — `360px` (push `460px`); `≥ 1400px` — `420px` (push `520px`). В разделе «Карта» на `≥ 768px` доступна кнопка расширения (`isMapExpanded`: до `min(600px..680px, 48vw)` со сдвигом `.guide-main-content.panel-open.map-expanded`).
- **Жест `drag-to-dismiss` (`< 768px`):** свайп вниз за `.mobile-pull-bar` и шапку смещает шторку (`translate3d`, `.is-dragging`) и при `> 72px` или `> 0.55 px/ms` закрывает панель.
- **Кроссфейд и Карта:** шапка и контент секций сменяются через `<AnimatePresence mode="wait">` (`panelSectionFade`), а `MapPanel` остаётся смонтированным (`hasMapBeenOpened`) и включает поиск `h-[42px]`, ленту чипсов точек (`fitBounds`), кнопки `40x40px` и нативную нижнюю карточку локации (`popoverBottom`).

---

## Типографика, Z-Index и стандарт контролов

1. **Тема и Hover:** `@custom-variant dark (&:where(.dark, .dark *));`, `--border-hover: color-mix(in srgb, var(--accent-color) 45%, var(--border-color));`.
2. **Иерархия Z-Index:** `TopNav`/`BottomNav` `z-[100]`, оверлей `SidePanel` `z-[210]`, `SidePanel` `z-[220]` / `z-[99]`, `LibraryScreen` overlay `z-[250]`, `ToastContainer` `z-[350]`, `Modal` `z-[500]`, `ConfirmDialog` `z-[600]`.
3. **Шкала типографики:**
   - **H1 Экран (`LibraryScreen`, `TopNav`):** `font-serif` (**Literata**) `font-bold tracking-tight`.
   - **H2 Модалка (`Modal`, `ConfirmDialog`):** `text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)]`.
   - **Подзаголовок (`subtitle`):** `text-xs font-medium text-[var(--text-muted)] mt-0.5 leading-snug`.
   - **Лейбл поля:** `text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5`.
4. **Стандарт контролов (`h-[42px]`):** обязателен для всех инпутов, поиска, полей кода/PIN (`text-left font-mono font-semibold tracking-[0.15em] uppercase`) и кнопок в модалках (`box-border rounded-xl px-3.5 text-sm`).

---

## Архитектура раздела «Библиотека» и безопасность Firestore

### 1. Мгновенная инициализация (`lib/tripInfo.ts` + `LibraryScreen.tsx`)
- **`getTripPhase(info)`** и **`formatTripDates`** — единственные источники истины для фаз и дат.
- **Zero-Lag Cache (`tripInfoCache` + `localStorage`):** `cacheTripInfo` сохраняет разобранные метаданные в ОЗУ и `localStorage` (`nomadic_trip_info_v1_${tripCode}`), а `App.tsx` прогревает кэш в фоне при загрузке списка поездок.
- В `LibraryScreen.tsx` стейты `tripInfos` и `offlineReady` инициализируются **синхронно внутри `useState(() => ...)`** из `getCachedTripInfo` и `getCachedOfflineReady`, поэтому уже в **1-м кадре** карточки рендерятся в своих целевых секциях (`В пути`, `Предстоящие`, `Без дат`, `Прошедшие`) без перескока во время анимации.

### 2. Карточка поездки (`TripPassportCard.tsx`)
- Единый стиль с `TripHero`: статус-бейдж + индикаторы (`CloudOff`, `Lock`, `KeyRound`) сверху слева, меню `…` справа, заголовок **Literata** + формула (`даты · дн. · точки`) на всю ширину, 1-строчная связанная нить маршрута, трек прогресса с `%` и заземлённый подвал быстрых действий. Корень без `overflow-hidden` (свечение вынесено во внутренний `rounded-[inherit] overflow-hidden` слой для авто-флипа меню `…` вверх).

### 3. Данные Firestore и безопасность (`src/lib/security.ts`)
- Пути: `trips/{tripCode}/guideContent`, `/notes/{noteId}`, `/bookmarks/{id}`, `/files/{fileId}`, `/meta/info` (`ownerUid`, `isLocked`, `hasPin`, `pinHash`).
- Любая запись содержит `authorId: auth.currentUser?.uid || null`; изменение/удаление — только автору. Коды генерируются через `generateSecureCode(6)`.


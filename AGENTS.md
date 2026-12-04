# Инструкции для ИИ-агентов (AGENTS.md)

Обязательное руководство перед изменениями (строгий лимит файла: ≤ 14 КБ).

## О проекте
**"Nomadic"** — PWA-платформа для самостоятельных путешественников с совместным чтением и редактированием путеводителей (Markdown), мультиформатным импортом (`.md`, `.txt`, `.html`, `.docx`, `.pdf`), созданием заметок и закладок в реальном времени.

**Стек технологий:**
- **React 19** + **Vite** + **TypeScript (`~5.9.3`)**
- **Framer Motion** (`framer-motion`) — пружинные анимации, плавающие элементы, модальные оверлеи.
- **Tailwind CSS** (v4) с CSS-переменными для динамической темы (светлая/тёмная).
- **Zustand** — стейт-менеджмент (`useAppStore`, `useDataStore`, `useUiStore`, `useLibraryStore`).
- **Firebase** (Firestore + Auth) — БД, авторизация, профили `users/{uid}`.
- **Marked + DOMPurify + html-react-parser** — безопасный рендеринг Markdown (`trips/{tripCode}/guideContent`).
- **Vite PWA Plugin** — офлайн-режим и манифест; **lucide-react** — иконки.

---

## Архитектура UI и модальных окон (Monolithic Spring Pattern)

Все модальные окна (`Modal.tsx`), диалоги (`ConfirmDialog.tsx`) и лайтбоксы (`ImageLightbox.tsx`) следуют **Monolithic Spring Pattern**:

### 1. Движок доступности (`@headlessui/react` + `framer-motion`)
- Все модалки строятся на базе `@headlessui/react` (`Dialog`, `DialogPanel`, `DialogTitle`, `Description` с `static` и `open={isOpen}`) внутри `<AnimatePresence>`.
- **Запрещено** использовать «сырой» `createPortal` или ручные `fixed`-оверлеи без фокус-трапа, `Escape`, `useScrollLock(isOpen)` и ARIA-атрибутов.

### 2. Монолитная панель, запрет `layout` и `AnimateHeight`
- Внутри `<DialogPanel as={Fragment}>` рендерится **ровно ОДИН корневой `<motion.div>`** (`rounded-t-[2rem] sm:rounded-[2rem]`, `max-h-[90dvh] sm:max-h-[88vh]`, `overflow-hidden`, `flex flex-col`, `antialiased`). Двойные карточки запрещены.
- **КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО** добавлять проп `layout` на корневой `<motion.div>` модальной карточки.
- **Двустороннее плавное изменение высоты (`src/components/ui/AnimateHeight.tsx`):**
  - Измеряет `offsetHeight` в `useLayoutEffect` + `ResizeObserver`; первое измерение (`prev === 'auto'`) — мгновенно (`duration: 0`), пружина `modalSpring` включается только при последующих изменениях высоты.
  - Модалки с табами (`AddTripModal`) сбрасывают активный таб синхронно во время рендера при `isOpen: false -> true`.
  - Переключение вкладок внутри `<AnimateHeight>` использует `<AnimatePresence mode="popLayout" initial={false}>` с чистой анимацией `opacity` (`0 -> 1 -> 0`) без `scale`.

### 3. Скролл и адаптивность (Mobile Bottom Sheet ↔ Desktop Centered Card)
- На внешнем `fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 pointer-events-none` контейнере **запрещён** `overflow-y-auto`. Скролл делегируется внутреннему блоку (`flex-1 overflow-y-auto min-h-0 overscroll-contain`).
- На мобильных окна открываются шторкой снизу (`items-end sm:items-center`), на десктопе — по центру. Безопасные зоны iOS: `pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]` (без футера) и `pb-[calc(env(safe-area-inset-bottom,0px)+0.875rem)] sm:pb-4` (с футером).

### 4. Пресеты анимаций (`src/lib/motionPresets.ts`) и Retina-типографика
Все анимации централизованы в `src/lib/motionPresets.ts` (хардкод литералов запрещён):
- **`backdropFade`:** `opacity: 0 -> 1 -> 0` (`duration: 0.2, ease: 'easeOut'`), `backdrop-blur-sm`.
- **`modalPanel` / `screenOverlay` / `cardItem` / `popoverTop` / `popoverBottom`:** чистая трансляция `y` + `opacity` без дробного `scale` — глифы рендерятся 1:1 без размытия и скачка хинтинга.
- **`inlineActionLeft` / `inlineActionRight` / `inlineCollapseY`:** пружинные пресеты (`toastSpring`) для появления/скрытия кнопок и инлайн-панелей (`overflow-hidden`).
- **`panelSectionFade`:** кроссфейд шапки и контента `SidePanel` (`opacity: 0 -> 1`, `y: 4 -> 0`, `160ms easeOut`).
- **Retina Typography (`src/index.css`, `src/main.tsx`):** шрифты — только `@fontsource` в `main.tsx` (Inter 400–700; Literata 400/600/700/900 + italic) с предзагрузкой кириллицы/латиницы через `document.fonts.load` до показа UI; CDN Google Fonts в `index.html` запрещён. На `html, body, input, button, textarea, select`: `-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; font-optical-sizing: auto; font-synthesis: none;`. На текстовых контейнерах запрещён постоянный `will-change-[transform,opacity]`.

### 5. `ConfirmDialog.tsx`, `SegmentedTabs.tsx` и `GuideEditorModal`
- **`ConfirmDialog.tsx`** (`z-[600]`): монолитная карточка `max-w-sm rounded-t-[2rem] sm:rounded-[2.5rem]`, бейдж `w-12 h-12 rounded-2xl mb-4 self-center` (`'danger' | 'warning' | 'info'`), кнопки `h-[42px]`, `initialFocus={cancelButtonRef}`, `useSafeModalClose`.
- **`SegmentedTabs.tsx`:** замер `offsetLeft`/`offsetTop`/`offsetWidth`/`offsetHeight` с `ResizeObserver`. При маунте `duration: 0`, при смене вкладки — `segmentedSpring`. Для 3+ вкладок — `flex-auto`.
- **`GuideEditorModal`:** `maxWidth` `3xl` ↔ `5xl`; высоты `!h-[86dvh] !max-h-[86dvh] sm:!h-[80vh] sm:!max-h-[80vh]` ↔ `100dvh full-bleed (мобайл) / sm 88vh rounded`; анимация `transition-[max-width,height,max-height,border-radius] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]` на панели редактора (в `ui/Modal.tsx` глобальных transition размеров НЕТ); разворот — `Maximize2/Minimize2` в `headerActions`; в Split-View ручной сплиттер `35%–65%` с синхронным скроллом по заголовкам и таблицам; таблицы в Превью оборачиваются в `<ScrollableTable>` (`src/components/guide/ScrollableTable.tsx`); конструкторы карточек (`+ День` и др.) на `< 640px` открываются нижней шторкой; закрытие с правками — через `ConfirmDialog`.

### 6. Журнальная обложка (`TripHero.tsx`) — Editorial + Expedition
Шапка — заголовок **Literata** слева и статус (`В пути`, `Скоро`, `Завершена`) справа со свечением (`--ta`, `blur-3xl`); формула (`formatTripDates · N дней · M точек`); трек маршрута (`01 · Старт`, `02..N`, `Финиш`, `items-baseline`, точки `w-2 h-2 self-center`); футер (`bg-[var(--highlight-bg)]/55`, `flex-nowrap`): `~N мин`, прогресс с `%`, пилюля «Продолжить с N% →».

### 7. Рельса-навигатор (`MiniMap.tsx`)
- В `opacity: 0` — `pointer-events: none`; интерактив только у `.visible`/`.active`. На `< 768px` скраббинг пилюлей `% ⇅`; на десктопе клик по маркеру — `vibrate(8)` + `scrollToAndHighlight(id, 120)`. Прогресс — `transform: scaleX()` `origin-left` без `transition`.
- **Тач-протокол пилюли (velocity-gating):** во время скролла `data-grabbable="false"` на `.minimap-pill` (`pointer-events: none` в CSS, включая `::before`); возврат через 380 мс после остановки. Нативный `touchstart` (`{ passive: false }`) синхронно ставит window-`touchmove` в capture; `data-grabbable` меняется только императивно (`dataset`), без React-state.
- **Десктопная рельса (768–1023px):** `pointerType === 'touch'` активирует драг после порога 8px (`startScroll + dy/trackHeight * maxScroll`, `railTouchDraggingRef`); тап = плавный скролл. Мышь — мгновенный прыжок при `pointerdown`.

### 8. Боковая панель (`SidePanel.tsx`), Карта (`MapPanel.tsx`) и `BottomNav.tsx`
- **Ширина `SidePanel`:** `< 768px` — `100vw` (шторка; для `.is-map` — `100dvh`); `768–1399px` — `360px` (push `460px` от `1024px`); `≥ 1400px` — `420px` (push `520px`). На `≥ 768px` в «Карте» — `isMapExpanded` до `min(600px..680px, 48vw)` (`.map-expanded`).
- **`drag-to-dismiss` (`< 768px`):** свайп за `.mobile-pull-bar`/шапку (`translate3d`); закрытие при `> 72px` или `> 0.55 px/ms`.
- **Кроссфейд:** `<AnimatePresence mode="wait">` (`panelSectionFade`); `MapPanel` (`hasMapBeenOpened`): поиск `h-[42px]`, чипсы (`fitBounds`), кнопки `40x40px`, карточка (`popoverBottom`).

---

## Типографика, Z-Index и стандарт контролов

1. **Тема и Hover:** `@custom-variant dark (&:where(.dark, .dark *));`, `--border-hover: color-mix(in srgb, var(--accent-color) 45%, var(--border-color));`.
2. **Иерархия Z-Index:** `TopNav`/`BottomNav` `z-[100]`, оверлей `SidePanel` `z-[210]`, `SidePanel` `z-[220]` / `z-[99]`, `LibraryScreen` overlay `z-[250]`, `ToastContainer` `z-[350]`, `Modal` `z-[500]`, `ConfirmDialog` `z-[600]`.
3. **Шкала типографики:** H1 Экран (`LibraryScreen`, `TopNav`) — `font-serif` (**Literata**) `font-bold tracking-tight`; H2 Модалка (`Modal`, `ConfirmDialog`) — `text-lg sm:text-[19px] font-bold tracking-tight leading-snug text-[var(--text-color)]`; Подзаголовок — `text-xs font-medium text-[var(--text-muted)] mt-0.5 leading-snug`; Лейбл поля — `text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5`.
4. **Стандарт контролов (`h-[42px]`):** обязателен для всех инпутов, поиска, полей кода/PIN (`text-left font-mono font-semibold tracking-[0.15em] uppercase`) и кнопок в модалках (`box-border rounded-xl px-3.5 text-sm`).

---

## Архитектура раздела «Библиотека» и безопасность Firestore

1. **Мгновенная инициализация (`lib/tripInfo.ts` + `LibraryScreen.tsx`):** `getTripPhase(info)` и `formatTripDates` — единственные источники истины. `cacheTripInfo` пишет в ОЗУ и `localStorage` (`nomadic_trip_info_v1_${tripCode}`); в `LibraryScreen.tsx` стейты `tripInfos`/`offlineReady` инициализируются синхронно (`useState(() => ...)`) в 1-м кадре без перескока.
2. **Карточка поездки (`TripPassportCard.tsx`):** статус-бейдж + индикаторы (`CloudOff`, `Lock`, `KeyRound`) слева, меню `…` справа, заголовок **Literata** + формула, нить маршрута, прогресс с `%` и подвал действий. Корень без `overflow-hidden` (свечение во внутреннем `rounded-[inherit] overflow-hidden` слое).
3. **Данные Firestore (`src/lib/security.ts`):** пути `trips/{tripCode}/guideContent`, `/notes/{noteId}`, `/bookmarks/{id}`, `/files/{fileId}`, `/meta/info` (`ownerUid`, `isLocked`, `hasPin`, `pinHash`). Любая запись содержит `authorId: auth.currentUser?.uid || null`; коды — `generateSecureCode(6)`.
4. **Стандарты среды:** TypeScript `~5.9.3` (не обновлять до 7.x); `prop-types` не добавлять. После изменений зависимостей запускать `npm install` (`npm ci` обязан проходить). Служебные медиа и личные гиды не размещать в `public/`. Линт: `npm run lint` = `tsc --noEmit && eslint .`.
5. **Аккаунты и безопасность:** Auth — `src/lib/authSync.ts` (`syncUserAccountAndLibrary`: `users/{uid}`, `libraries/{code}`). Владение заметками — только по `authorId`/`previousUid` (`isItemOwner`). Массовые записи — `writeBatch` (≤450/коммит). Конвертер (`guideConverter.ts`) — только `textContent`; рендер гайдов — `DOMPurify`; `countryPalette.ts` — динамический `await import`.

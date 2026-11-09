# Инструкции для ИИ-агентов (AGENTS.md)

Обязательное руководство перед изменениями (строгий лимит файла: ≤ 14 КБ).

## О проекте
**"Nomadic"** — PWA-платформа для самостоятельных путешественников с совместным чтением путеводителей (Markdown), созданием заметок и закладок в реальном времени.

**Стек технологий:**
- **React 19** + **Vite** + **TypeScript**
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
- **`modalPanel` / `screenOverlay` / `cardItem`:** чистая трансляция `y` + `opacity` без дробного `scale` — глифы рендерятся 1:1 без скачка хинтинга.
- **`panelSectionFade`:** кроссфейд шапки и контента `SidePanel` (`opacity: 0 -> 1`, `y: 4 -> 0`, `160ms easeOut`).
- **`popoverTop` / `popoverBottom` / `bannerTop` / `selectList`:** пружина `stiffness: 450–500, damping: 32–35`.
- **Retina & HiDPI Typography Standard (`src/index.css`):** шрифты — только `@fontsource` в `main.tsx` (Inter 400–700; Literata 400/600/700/900 + italic); CDN Google Fonts в `index.html` запрещён (дубль загрузки, офлайн-риск). На `body`: `font-optical-sizing: auto; font-synthesis: none; text-rendering: optimizeLegibility;`. Сглаживание: 1x светлая — `subpixel-antialiased`; на `min-resolution: 192dpi` и в `.dark` — `antialiased`/`grayscale`. На статичных текстовых контейнерах (`LibraryScreen`, `TripPassportCard`, `App`) запрещён постоянный `will-change-[transform,opacity]`.

### 5. Диалог подтверждения (`ConfirmDialog.tsx`) и `SegmentedTabs.tsx`
- **`ConfirmDialog.tsx`** (`z-[600]`): монолитная карточка `max-w-sm rounded-t-[2rem] sm:rounded-[2.5rem]`, центрированный бейдж `w-12 h-12 rounded-2xl mb-4 self-center` (`'danger' | 'warning' | 'info'`), кнопки `h-[42px]`, `initialFocus={cancelButtonRef}`, защита через `useSafeModalClose`.
- **`SegmentedTabs.tsx`:** измерение через `offsetLeft`/`offsetTop`/`offsetWidth`/`offsetHeight` с `ResizeObserver`. При маунте пилюля встаёт мгновенно (`duration: 0`), пружина `segmentedSpring` включается только при смене вкладки. Для 3+ вкладок — `flex-auto`.

### 6. Журнальная обложка путеводителя (`TripHero.tsx`) — Editorial + Expedition
Гибрид `01 Editorial + 02 Expedition Route`: шапка — заголовок **Literata** слева и календарный статус (`В пути`, `Скоро`, `Завершена`) справа со свечением (`--ta`, `blur-3xl`); формула масштаба (`formatTripDates · N дней · M точек`); связанный трек маршрута с узлами (`01 · Старт`, `02..N`, `Финиш`, выравнивание `items-baseline`, точки `w-2 h-2 self-center`); заземлённый футер (`bg-[var(--highlight-bg)]/55`, `flex-nowrap`): `~N мин`, трек прогресса с `%`, акцентная пилюля «Продолжить с N% →».

### 7. Рельса-навигатор (`MiniMap.tsx`)
- В `opacity: 0` — `pointer-events: none`; интерактив только у `.visible`/`.active`. На `< 768px` скраббинг пилюлей `% ⇅`; на десктопе клик по маркеру — `vibrate(8)` + `scrollToAndHighlight(id, 120)`. Прогресс — `transform: scaleX()` `origin-left` без `transition`.
- **Тач-протокол пилюли (velocity-gating, анти-захват флика):** во время активного скролла пилюля декоративная — `data-grabbable="false"` на `.minimap-pill` даёт `pointer-events: none` (CSS в index.css, включая `::before`-хит-зону); интерактивность возвращается через 380 мс после остановки скролла. Пилюля НЕ должна перехватывать касание, прилетевшее под палец во время прокрутки. Нативный `touchstart`-листенер пилюли вешается с `{ passive: false }` и синхронно ставит window-`touchmove` в capture; deps эффекта НЕ содержат `clampedFraction` (иначе переаттач каждый кадр + гонка «новый DOM-узел без слушателя» после AnimatePresence-ремаунта — эффект обязан зависеть от факта монтирования пилюли).
- **Тач-протокол десктопной рельсы (планшеты 768–1023px):** `pointerType === 'touch'` НЕ прыгает мгновенно на точку касания. Драг активируется после порога 8px и идёт ОТНОСИТЕЛЬНО пальца (`startScroll + dy/trackHeight * maxScroll`, 1:1 с длиной рельсы); тап без движения = плавный переход (`behavior: 'smooth'`) к позиции. Мышь сохраняет прежнее поведение: мгновенный прыжок на точку при pointerdown. Состояние тач-драга — в ref (`railTouchDraggingRef`), не в React-state: state в handler-замыкании опаздывает на первые кадры жеста.
- **Изменение `data-grabbable` — только императивно** (прямой `dataset` из rAF/scroll-listener), не через React-state: переключение происходит на каждый кадр скролла, state-циклы здесь — прямой путь к джанке.

### 8. Боковая панель (`SidePanel.tsx`), Карта (`MapPanel.tsx`) и навигация (`BottomNav.tsx`)
- **Ширина `SidePanel`:** `< 768px` — `100vw` (шторка снизу; для карты `.is-map` — `100dvh`); `768–1399px` — `360px` (оверлей → push `460px` от `1024px`); `≥ 1400px` — `420px` (push `520px`). На `≥ 768px` в «Карте» — расширение `isMapExpanded` до `min(600px..680px, 48vw)` (`.map-expanded`).
- **`drag-to-dismiss` (`< 768px`):** свайп за `.mobile-pull-bar` и шапку смещает шторку (`translate3d`); закрытие при `> 72px` или `> 0.55 px/ms`.
- **Кроссфейд:** шапка/контент — `<AnimatePresence mode="wait">` (`panelSectionFade`); `MapPanel` не размонтируется (`hasMapBeenOpened`): поиск `h-[42px]`, чипсы (`fitBounds`), кнопки `40x40px`, карточка локации (`popoverBottom`).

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
- **Zero-Lag Cache:** `cacheTripInfo` пишет метаданные в ОЗУ и `localStorage` (`nomadic_trip_info_v1_${tripCode}`); `App.tsx` прогревает кэш в фоне.
- В `LibraryScreen.tsx` стейты `tripInfos`/`offlineReady` инициализируются **синхронно (`useState(() => ...)`)** из `getCachedTripInfo`/`getCachedOfflineReady` — уже в **1-м кадре** карточки стоят в своих секциях без перескока.

### 2. Карточка поездки (`TripPassportCard.tsx`)
- Единый стиль с `TripHero`: статус-бейдж + индикаторы (`CloudOff`, `Lock`, `KeyRound`) сверху слева, меню `…` справа, заголовок **Literata** + формула (`даты · дн. · точки`) на всю ширину, 1-строчная связанная нить маршрута, трек прогресса с `%` и заземлённый подвал быстрых действий. Корень без `overflow-hidden` (свечение вынесено во внутренний `rounded-[inherit] overflow-hidden` слой для авто-флипа меню `…` вверх).

### 3. Данные Firestore и безопасность (`src/lib/security.ts`)
- Пути: `trips/{tripCode}/guideContent`, `/notes/{noteId}`, `/bookmarks/{id}`, `/files/{fileId}`, `/meta/info` (`ownerUid`, `isLocked`, `hasPin`, `pinHash`).
- Любая запись содержит `authorId: auth.currentUser?.uid || null`; изменение/удаление — только автору. Коды генерируются через `generateSecureCode(6)`.


### 4. Стандарты среды (нарушение ломает сборку AI Studio)
- TypeScript `~5.9.3` — не обновлять до 7.x (несовместим с typescript-eslint и тулчейном). `prop-types`/`@types/prop-types` не добавлять.
- После любых изменений зависимостей запускать `npm install` (обновляет `package-lock.json`): `npm ci` обязан проходить.
- Служебные медиа не размещать в `public/assets` (попадают в precache SW); ассеты AI Studio держать вне `public/`.
- Линт: `npm run lint` = `tsc --noEmit && eslint .`; новый код не должен добавлять ошибок линта.

### 5. Данные, аккаунты и безопасность
- Auth — единая точка `src/lib/authSync.ts` (`syncUserAccountAndLibrary`: профиль `users/{uid}`, библиотека `libraries/{code}`). Email-верификация: `emailVerified` в `useAppStore`, повтор `sendVerificationEmail` (cooldown 60с), `?mode=verifyEmail` в `App.tsx`.
- Заметки: мэтч и владение — только по `authorId`/`previousUid` (`isItemOwner`, `isOwner` NotesPanel); имя — отображение и одноразовый бэкфилл гостевых заметок; прав по совпадению имён нет.
- Массовые записи — `writeBatch` (≤450/коммит): синк заметок, `registerAuthorsInTrips`, перенос библиотеки; циклы `setDoc`/`updateDoc` на каждый документ запрещены.
- Конвертер (`guideConverter.ts`): парсинг — только `textContent`; рендер гайдов — только DOMPurify; внешних API-ключей нет.
- `countryPalette.ts` подключать динамически (`await import`) — не в критическом пути рендера.

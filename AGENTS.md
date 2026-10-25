# Инструкции для ИИ-агентов (AGENTS.md)

Обязательное руководство для моделей и разработчиков перед внесением изменений.

## О проекте
**"Nomadic"** — PWA-платформа для самостоятельных путешественников с совместным чтением путеводителей (Markdown), созданием заметок и закладок в реальном времени.

**Стек технологий:**
- **React 19** + **Vite** + **TypeScript**
- **Framer Motion** (`framer-motion`) — физические пружинные анимации, плавающие элементы, модальные оверлеи.
- **Tailwind CSS** (v4) с нативными CSS-переменными для динамической темы (светлая/тёмная).
- **Zustand** — стейт-менеджмент (`useAppStore`, `useDataStore`, `useUiStore`, `useLibraryStore`).
- **Firebase** (Firestore + Anonymous Auth) — база данных и авторизация.
- **Marked + DOMPurify + html-react-parser** — безопасный рендеринг Markdown (`trips/{tripCode}/guideContent`).
- **Vite PWA Plugin** — офлайн-режим и манифест.
- **lucide-react** — иконки.

---

## Архитектура UI-компонентов и модальных окон

### 1. Базовый модал (`src/components/ui/Modal.tsx`)
Все диалоги и шторки строятся на базе унифицированного компонента `Modal`:
- **Мобильные (< 640px):** Нижняя шторка с drag-to-dismiss (`drag="y"`, `dragElastic`, drag handle) и безопасной зоной `safe-area-inset-bottom`.
- **Десктоп (≥ 640px):** Центрированная карточка с плавной пружиной.
- **Анимация высоты (`animateHeight`):**
  - Панель анимирует высоту через `layout`.
  - Все прямые дети панели (ручка, заголовок, скролл-контент, футер) обязаны иметь `layout={childLayout}` (где `childLayout = animateHeight ? ('position' as const) : undefined`), предотвращая искажения текста при трансформациях.
- **Фокус и доступность:** Фокус по умолчанию (`initialFocusRef`) устанавливается на безопасный элемент (например, кнопку отмены), а не на деструктивное действие.

### 2. Подтверждения опасных действий (`ConfirmDialog.tsx`)
- Диалог строится через `createPortal` на `document.body`.
- `AnimatePresence` располагается снаружи условного рендеринга `{isOpen && ...}`.
- Фокус строго на кнопке «Отмена».
- Закрытие по `Escape` перехватывается на фазе capture (`window.addEventListener('keydown', h, true)` с `stopPropagation()`), чтобы не закрывать фоновые панели.
- `useScrollLock(isOpen)` блокирует фоновый скролл.

### 3. Сегмент-контролы (`src/components/ui/SegmentedTabs.tsx`)
- Плавное переключение через Framer Motion `layoutId` и пресет `segmentedSpring`.
- Поддержка размеров: `size="md"` (по умолчанию) и `size="sm"`.
- Поддержка `fullWidth` (по умолчанию `true`) и компактного режима `fullWidth={false}`.
- Поддержка опциональных иконок `icon?: ReactNode` в `options`.

### 4. Плавающие элементы и тосты (`ToastContainer.tsx`)
- Двухуровневая изоляция: внешний контейнер `fixed pointer-events-none` (без `transition-all` / `duration-*`) + внутренний `<motion.div layout="position">` с `pointer-events-auto`, `isolate` и `transform-gpu`.
- `<AnimatePresence mode="popLayout">` предотвращает скачки соседних тостов при удалении.
- Плотный фон `bg-[var(--surface-color)]` предотвращает артефакты `backdrop-blur` в движках WebKit.

### 5. Пресеты анимаций (`src/lib/motionPresets.ts`)
Все параметры анимаций (пружины, переходы модалок, списков и селектов) выносятся в единый файл пресетов. Запрещен хардкод литералов анимаций внутри разрозненных компонентов.

### 6. Боковая панель (`SidePanel.tsx`) — шапка в токенах Modal
- **Ручка шторки** — компактная `"mt-2 mb-1"` (неотрицательный margin-bottom, чтобы ручка высотой 4px не перекрывалась фоном).
- **Высота шапки:** мобильная шторка — `py-1.5` (~48px), десктопный док — `md:h-[56px]`. `var(--header-height)` с `env(safe-area-inset-top)` в шапке панели запрещён: шторка стартует на 15vh, не под статус-баром.
- **Крестик и заголовок** — те же токены, что в `Modal.tsx`: `X` = `p-2 -mr-2 rounded-xl hover:bg-[var(--highlight-bg)]`; заголовок = `text-lg` на мобиле, `md:text-[15px]` в доке.
- **Исключение** — `is-map` шапка: полный экран, safe-area сверху сохраняется.

---

## Адаптивность и лейаут

### 1. Адаптивная ширина боковой панели (`SidePanel.tsx`)
| Тип устройства | Медиа-запрос | Ширина панели (`--side-panel-width`) | Сдвиг контента (`.panel-open`) | Поведение |
|---|---|---|---|---|
| **Мобильные (< 768px)** | `< 768px` | `100vw` | `0` | Нижняя шторка / оверлей снизу |
| **Планшеты в портрете** | `768px - 1023px` | `360px` | `0` | Боковой оверлей слева |
| **Планшеты в альбоме / iPad Pro 11"** | `1024px - 1399px` или `(pointer: coarse)` | **360px** | **460px** (`100px` навигация + `360px` панель) | **Push-лейаут** |
| **Десктопные ПК** | `≥ 1400px` и `(hover: hover) and (pointer: fine)` | **420px** | **520px** (`100px` навигация + `420px` панель) | **Push-лейаут** |

Сдвиг контента рассчитывается строго динамически через CSS-переменные:
`padding-left: calc(var(--sidebar-width, 100px) + var(--side-panel-width, 360px));`. Хардкод отступов в Tailwind-классах запрещен.

### 2. Чипы фильтрации заметок (`NotesPanel.tsx`)
- Внутренний контейнер чипов имеет `px-4 min-w-max`, внешний скролл-контейнер — `px-0` (исключает залипание крайних чипов).
- Поддерживается горизонтальный скролл колесом мыши (`onWheel`), свайпы (`overscroll-x-contain`, `touch-pan-x`) и тактильный отклик `vibrate(8)`.

---

## Стабильность UI и стилизация

1. **Тайловый вариант темы (Tailwind v4):**
   В `src/index.css` сразу после `@import "tailwindcss";` задан `@custom-variant dark (&:where(.dark, .dark *));`, чтобы утилиты `dark:` следовали теме приложения, а не ОС.
2. **Цветовой токен hover-обводки:**
   Используется переменная `--border-hover: color-mix(in srgb, var(--accent-color) 45%, var(--border-color));` для hover-состояний интерактивных списков и карточек.
3. **Иерархия Z-Index:**
   - `TopNav`, `BottomNav`: `z-[100]`
   - Оверлей `SidePanel`: `z-[210]` (мобильные)
   - `SidePanel`: `z-[220]` (мобильные) / `z-[99]` (десктоп пуш)
   - Тосты `ToastContainer`: `z-[350]`
   - Модалы на базе `Modal`: `z-[500]`
   - `ConfirmDialog` бэкдроп: `z-[9998]`, карточка: `z-[9999]`
4. **Типографика и Safe Areas:**
   - Основной шрифт — **Inter** (`--font-main`). Без засечек в основном интерфейсе.
   - Учет `env(safe-area-inset-bottom)` во всех фиксированных и мобильных блоках.
   - Виброотклик: `vibrate(8)` для табов/чипов, `vibrate([15, 50, 15])` для опасных действий.

---

## Работа с данными (Firebase Firestore)

- `trips/{tripCode}/guideContent` — содержимое путеводителя (Markdown).
- `trips/{tripCode}/notes/{noteId}` — заметки с файлами.
- `trips/{tripCode}/bookmarks/{id}` — закладки.
- `trips/{tripCode}/files/{fileId}` — метаданные файлов, `/chunks/{chunkId}` — фрагменты (base64).

**Правило владения (`authorId`):**
Любая пользовательская запись обязана содержать `authorId: auth.currentUser?.uid || null`. В `firestore.rules` чтение доступно по `tripCode`, а `update`/`delete` разрешены только автору.

**Ссылки и шаринг:**
- Канонический формат: `${window.location.origin}/?join=${tripCode}`.
- Сохранение инвайт-кода в `localStorage ('nomadic_pending_join')`.
- Zero-wait prefetch: фоновое скачивание путеводителя в кэш IndexedDB во время онбординга.

**Безопасность и доступ к поездкам (`src/lib/security.ts`):**
- Генерация кодов: строго через `generateSecureCode(6)` (`crypto.getRandomValues`).
- В плейсхолдерах запрещено использовать реальные коды — только нейтральные макеты `ABC123`.
- Метаданные `trips/{tripCode}/meta/info`: фиксируют `ownerUid`, `isLocked` (закрытая поездка), `hasPin` и `pinHash`.
- Защита от перебора кодов: клиентский rate-limiting на 3 неудачные попытки с 30-секундным cooldown.
- Меню управления поездкой: модал `TripSecurityModal` позволяет создателю менять статус блокировки, задавать/удалять PIN, удалять участников и безопасно ротировать код.

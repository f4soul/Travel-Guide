# Nomadic

**Nomadic** — PWA-платформа для самостоятельных и совместных путешествий. Позволяет создавать, импортировать и редактировать интерактивные путеводители, делиться поездками по коду или ссылке, вести заметки с геопривязкой, прикреплять файлы и работать полностью офлайн.

---

## Ключевые возможности

### 1. Создание, мультиформатный импорт и встроенный редактор путеводителей
* **3 пути создания поездки (`AddTripModal`):**
  * **Загрузить файл:** локальный конвертер (`src/lib/guideConverter.ts`) прямо в браузере без внешних API преобразует файлы **`.md`**, **`.txt`**, **`.html`**, **`.docx`** и **`.pdf`** в структурированный Markdown-путеводитель.
  * **Сгенерировать с ИИ:** встроенный конструктор **Мастер-промпта** (форматы *«По дням»*, *«Уикенд»*, *«Экспедиция»*) создаёт готовый системный промпт для любого ИИ (ChatGPT, Claude, Gemini, DeepSeek), чтобы получить путеводитель, на 100% совместимый с парсером Nomadic.
  * **Начать с шаблона:** мгновенный старт по готовому скелету маршрута с автоматической подстановкой ключевых городов и цветовой палитры страны.
* **Встроенный редактор путеводителя (`GuideEditorModal`):**
  * Режимы **Текст**, **Превью** и **Сплит** (с плавным перетаскиванием разделителя в диапазоне `35%–65%` и синхронным скроллом по заголовкам и таблицам).
  * Редактирование как всего документа целиком, так и отдельных глав/подразделов с возможностью перемещения секций вверх и вниз (`↑` / `↓`).
  * Конструкторы быстрых карточек (**`+ День`**, **`+ Локация`**, **`+ Блюдо`**, **`+ Отель`**) и панель Markdown-инструментов.
  * Стабилизированная Retina-типографика и интерактивные таблицы (`ScrollableTable`) с пошаговой горизонтальной прокруткой в режиме предпросмотра.

### 2. Журнальная обложка (`TripHero`) и Библиотека поездок (`LibraryScreen`)
* **Единый паспорт поездки (`TripHero` + `TripPassportCard`):** журнальная типографика **Literata**, автоматическое определение фазы поездки (*«В пути»*, *«Скоро»*, *«Завершена»*), формула масштаба (`даты · дни · точки`), связанная нить маршрута, оценка времени чтения и трек прогресса с кнопкой **«Продолжить с N% →»**.
* **Динамическая палитра стран (`countryPalette.ts`):** автоматический подбор фирменных акцентных оттенков для светлой и тёмной темы по стране или городам маршрута.
* **Zero-Lag Cache:** синхронное восстановление метаданных и офлайн-статуса поездок из локального кэша в первом кадре рендера без скачков верстки.

### 3. Чтение и навигация
* **Иерархическое оглавление-аккордеон (`TocPanel`):** автоматическая группировка глав и локаций (`H1–H3`) с фильтрацией микро-рубрик `H4`, авто-раскрытием текущей читаемой секции и мгновенным поиском по тексту (`SearchPanel`).
* **Рельса-навигатор (`MiniMap`):** интерактивная шкала прогресса и глав с защитой от случайных касаний при инерционном скролле (`velocity-gating`) на мобильных устройствах.
* **Копирование в 1 тап и интерактивные таблицы:** любое название станции, адрес или координату в `` `инлайн-коде` `` можно скопировать одним нажатием, а широкие таблицы оснащены кнопками пошаговой прокрутки `<` / `>`.

### 4. Совместные поездки, заметки и безопасность
* **Совместный доступ (Share & Join):** приглашение участников по 6-значному коду или прямой ссылке `?join=CODE` с фоновой предзагрузкой текста (`Zero-wait Prefetching`).
* **Защита поездки (`TripSecurityModal`, `TripPinModal`):** владелец путеводителя может закрыть доступ к поездке (`Lock`) или установить **PIN-код** (проверка через SHA-256 хеш с солью в Web Crypto API).
* **Аккаунты и синхронизация (`AuthModal`, `authSync.ts`):** вход через **Google**, **Apple** или **Email + пароль** (с верификацией адреса), а также гостевой режим с бесшовным переносом созданных заметок, закладок и библиотеки при привязке аккаунта.
* **Заметки и медиафайлы (`NotesPanel`):** обсуждения с привязкой к разделам путеводителя, фильтрацией по городам, прикреплением геолокации и фотографий/документов, а также устойчивым сопоставлением разделов (`sectionMatcher.ts`) при редактировании текста гида.

### 5. Двойная картография, погода и 100% Offline-First
* **Карты (`MapPanel`):** встроенная офлайн-карта **Leaflet** (кэширование тайлов Carto/OSM/Esri через Service Worker) + поддержка **Google Maps** при наличии ключа API.
* **Погода (`WeatherPanel`):** актуальная сводка и прогноз по точкам маршрута и GPS/IP-геопозиции через Open-Meteo.
* **Полноценный PWA:** кэширование путеводителей в IndexedDB (`guideCache.ts`), постоянный многовкладочный кэш Firestore (`persistentLocalCache`, 50 МБ) и локальные шрифты `@fontsource` (Inter + Literata) в precache Service Worker.

---

## Стек технологий

* **Frontend:** React 19, TypeScript (`~5.9.3`), Vite 6, Tailwind CSS v4.
* **Анимации и доступность:** Framer Motion + `@headlessui/react` (архитектура *Monolithic Spring Pattern*).
* **Стейт-менеджмент:** Zustand (`useAppStore`, `useDataStore`, `useUiStore`, `useLibraryStore`).
* **Backend & Auth:** Firebase (Firestore + Authentication: Anonymous, Google, Apple, Email/Password).
* **Markdown & Безопасность:** `marked` + `dompurify` + `html-react-parser`.
* **Карты и PWA:** `leaflet`, `react-leaflet`, `@vis.gl/react-google-maps`, `vite-plugin-pwa` (Workbox).

---

## Быстрый старт и настройка окружения

1. **Установите зависимости:**
   ```bash
   npm install
   ```
2. **Настройте переменные окружения:**
   Скопируйте `.env.example` в `.env.local` и укажите параметры вашего проекта Firebase (и при необходимости ключ Google Maps):
   ```dotenv
   VITE_FIREBASE_PROJECT_ID=your-project-id
   VITE_FIREBASE_APP_ID=your-app-id
   VITE_FIREBASE_API_KEY=your-firebase-web-api-key
   VITE_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com
   VITE_FIREBASE_DATABASE_ID=(default)
   VITE_FIREBASE_STORAGE_BUCKET=your-project-id.firebasestorage.app
   VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
   VITE_FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX
   VITE_GOOGLE_MAPS_API_KEY=
   ```
   > **Примечание о безопасности:** Клиентские ключи Firebase Web SDK являются публичными идентификаторами проекта и защищаются правилами `firestore.rules` (разграничение доступа по `request.auth.uid`). Если `VITE_GOOGLE_MAPS_API_KEY` не задан, приложение автоматически использует встроенный движок карт **Leaflet (OpenStreetMap / Carto)** без ключей.

3. **Запустите сервер разработки:**
   ```bash
   npm run dev
   ```
4. **Проверка типов, линтинг и сборка:**
   ```bash
   npm run lint
   npm run build
   ```

---

## Структура проекта

```text
├── src/
│   ├── components/
│   │   ├── common/      # ConfirmDialog, ImageLightbox, CompassLoader, TravelerAvatar, ErrorBoundary
│   │   ├── guide/       # MarkdownReader, TripHero, ScrollableTable
│   │   ├── layout/      # TopNav, BottomNav, MiniMap, ReadingProgress, ScrollToTop, ToastContainer
│   │   ├── library/     # LibraryScreen, TripPassportCard, AddTripModal
│   │   ├── modals/      # GuideEditorModal, SidePanel, NotesPanel, MapPanel, TocPanel, AuthModal и др.
│   │   └── ui/          # Modal, AnimateHeight, SegmentedTabs, DatePicker, RouteSerpentineRows
│   ├── hooks/           # useReadingProgress, useGeolocation, useWeather, useScrollLock и др.
│   ├── lib/             # firebase, authSync, security, tripInfo, guideConverter, guideTemplates, countryPalette
│   ├── store/           # Zustand-сторы: useAppStore, useDataStore, useLibraryStore, useUiStore
│   ├── App.tsx          # Корневой компонент и координация экранов
│   ├── index.css        # Дизайн-токены тем, Retina-типографика и стили Markdown
│   └── main.tsx         # Инициализация PWA и предзагрузка шрифтов @fontsource
├── public/              # Иконки PWA, manifest.json, offline.html
├── firestore.rules      # Правила безопасности Cloud Firestore
├── AGENTS.md            # Архитектурные стандарты и дизайн-система проекта
└── DOCS.md              # Подробная техническая документация
```

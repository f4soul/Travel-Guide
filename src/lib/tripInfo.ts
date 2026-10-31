/**
 * Утилита извлечения метаданных о поездке из markdown-гайда.
 * Работает с исходным markdown-текстом (до рендера), без обращения к DOM.
 *
 * @example
 * // Пример 1: Извлечение информации из реального путеводителя
 * const markdown = `# 🇨🇳 Китай 2026\n\n### Сиань → Чунцин → Чэнду ↔ Цзючжайгоу\n\n**10–24 октября 2026**\n\n> Персональный путеводитель`;
 * const info = extractTripInfo(markdown);
 * // info.title -> "🇨🇳 Китай 2026"
 * // info.route -> ["Сиань", "Чунцин", "Чэнду", "Цзючжайгоу"]
 * // info.dateFrom -> Date(2026, 9, 10)
 * // info.dateTo -> Date(2026, 9, 24)
 * // info.subtitle -> "Персональный путеводитель"
 *
 * @example
 * // Пример 2: Обратный отсчёт до поездки (upcoming)
 * const countdown = getTripCountdown(info, new Date(2026, 9, 5));
 * // countdown.state -> 'upcoming'
 * // countdown.label -> "До вылета: 5 дней"
 *
 * @example
 * // Пример 3: Текущий день активной поездки (active)
 * const activeCountdown = getTripCountdown(info, new Date(2026, 9, 10));
 * // activeCountdown.state -> 'active'
 * // activeCountdown.label -> "День 1 из 15"
 *
 * @example
 * // Пример 4: Завершённая поездка (past)
 * const pastCountdown = getTripCountdown(info, new Date(2026, 9, 25));
 * // pastCountdown.state -> 'past'
 * // pastCountdown.label -> "Поездка завершилась"
 */

export interface TripInfo {
  title: string | null;      // текст первого H1
  route: string[] | null;    // например ["Сиань","Чунцин","Чэнду","Цзючжайгоу"]
  dateFrom: Date | null;
  dateTo: Date | null;
  subtitle: string | null;
}

export type TripCountdownState = 'upcoming' | 'active' | 'past' | 'unknown';

export interface TripCountdownResult {
  label: string;
  state: TripCountdownState;
}

/** Словарь русских месяцев (родительный и именительный падежи) -> 0-индексированный месяц JS Date */
const MONTHS_MAP: Record<string, number> = {
  // Родительный падеж
  'января': 0,
  'февраля': 1,
  'марта': 2,
  'апреля': 3,
  'мая': 4,
  'июня': 5,
  'июля': 6,
  'августа': 7,
  'сентября': 8,
  'октября': 9,
  'ноября': 10,
  'декабря': 11,
  // Именительный падеж
  'январь': 0,
  'февраль': 1,
  'март': 2,
  'апрель': 3,
  'май': 4,
  'июнь': 5,
  'июль': 6,
  'август': 7,
  'сентябрь': 8,
  'октябрь': 9,
  'ноябрь': 10,
  'декабрь': 11,
};

/** Очистка строки от markdown-символов разметки ` * _ ~ */
function cleanMarkdownFormatting(str: string): string {
  return str.replace(/[`*_~]/g, '').trim();
}

/** Склонение слова "день" в русском языке (1 день / 2 дня / 5 дней) */
function getDaysDeclension(days: number): string {
  const absDays = Math.abs(days);
  const mod10 = absDays % 10;
  const mod100 = absDays % 100;

  if (mod100 >= 11 && mod100 <= 19) {
    return 'дней';
  }
  if (mod10 === 1) {
    return 'день';
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return 'дня';
  }
  return 'дней';
}

/**
 * Парсер даты с русским месяцем и годом из фрагмента текста.
 * Поддерживает форматы:
 * - "10–24 октября 2026", "10-24 октября 2026"
 * - "с 10 по 24 октября 2026"
 * - "10 октября 2026"
 * - Диапазоны через границу месяцев: "28 октября - 5 ноября 2026", "с 28 октября по 5 ноября 2026"
 */
function parseDatesFromText(text: string): { dateFrom: Date; dateTo: Date } | null {
  const monthNames = Object.keys(MONTHS_MAP).join('|');
  const dash = '[-–—]';

  // 1. Диапазон дат через два месяца: "с 28 октября по 5 ноября 2026" / "28 октября – 5 ноября 2026"
  const crossMonthRegex = new RegExp(
    `(?:с\\s+)?(\\d{1,2})\\s+(${monthNames})\\s*(?:по|${dash})\\s*(\\d{1,2})\\s+(${monthNames})\\s+(\\d{4})`,
    'i'
  );
  const crossMatch = text.match(crossMonthRegex);
  if (crossMatch) {
    const day1 = parseInt(crossMatch[1], 10);
    const m1 = MONTHS_MAP[crossMatch[2].toLowerCase()];
    const day2 = parseInt(crossMatch[3], 10);
    const m2 = MONTHS_MAP[crossMatch[4].toLowerCase()];
    const year = parseInt(crossMatch[5], 10);

    if (m1 !== undefined && m2 !== undefined && !isNaN(day1) && !isNaN(day2) && !isNaN(year)) {
      const d1 = new Date(year, m1, day1, 0, 0, 0, 0);
      const d2 = new Date(year, m2, day2, 0, 0, 0, 0);
      return {
        dateFrom: d1 <= d2 ? d1 : d2,
        dateTo: d1 <= d2 ? d2 : d1,
      };
    }
  }

  // 2. Диапазон дат в одном месяце: "10–24 октября 2026" / "с 10 по 24 октября 2026" / "10-24 октября 2026"
  const sameMonthRegex = new RegExp(
    `(?:с\\s+)?(\\d{1,2})\\s*(?:по|${dash})\\s*(\\d{1,2})\\s+(${monthNames})\\s+(\\d{4})`,
    'i'
  );
  const sameMatch = text.match(sameMonthRegex);
  if (sameMatch) {
    const day1 = parseInt(sameMatch[1], 10);
    const day2 = parseInt(sameMatch[2], 10);
    const m = MONTHS_MAP[sameMatch[3].toLowerCase()];
    const year = parseInt(sameMatch[4], 10);

    if (m !== undefined && !isNaN(day1) && !isNaN(day2) && !isNaN(year)) {
      const d1 = new Date(year, m, day1, 0, 0, 0, 0);
      const d2 = new Date(year, m, day2, 0, 0, 0, 0);
      return {
        dateFrom: d1 <= d2 ? d1 : d2,
        dateTo: d1 <= d2 ? d2 : d1,
      };
    }
  }

  // 3. Одиночная дата: "10 октября 2026"
  const singleDateRegex = new RegExp(
    `(\\d{1,2})\\s+(${monthNames})\\s+(\\d{4})`,
    'i'
  );
  const singleMatch = text.match(singleDateRegex);
  if (singleMatch) {
    const day = parseInt(singleMatch[1], 10);
    const m = MONTHS_MAP[singleMatch[2].toLowerCase()];
    const year = parseInt(singleMatch[3], 10);

    if (m !== undefined && !isNaN(day) && !isNaN(year)) {
      const d = new Date(year, m, day, 0, 0, 0, 0);
      return {
        dateFrom: d,
        dateTo: d,
      };
    }
  }

  return null;
}

/**
 * Извлекает метаданные поездки из markdown-текста путеводителя.
 * 
 * @param markdown - Исходный markdown-текст путеводителя
 * @returns Структурированная информация о поездке
 */
export function extractTripInfo(markdown: string): TripInfo {
  if (!markdown || typeof markdown !== 'string') {
    return {
      title: null,
      route: null,
      dateFrom: null,
      dateTo: null,
      subtitle: null,
    };
  }

  const lines = markdown.split('\n');

  // 1. Извлечение заголовка (первая строка, начинающаяся с "# ")
  let title: string | null = null;
  let h1Index = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^#\s+(.+)$/);
    if (match) {
      const cleaned = cleanMarkdownFormatting(match[1]);
      if (cleaned.length > 0) {
        title = cleaned;
        h1Index = i;
        break;
      }
    }
  }

  // 2. Извлечение подзаголовка (первая строка-цитата после H1, начинающаяся с "> ", исключая предупреждения и сноски о питании)
  let subtitle: string | null = null;
  const startIndex = h1Index >= 0 ? h1Index + 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i];
    const quoteMatch = line.match(/^\s*>\s*(.+)$/);
    if (quoteMatch) {
      const cleaned = cleanMarkdownFormatting(quoteMatch[1]);
      // Игнорируем технические дисклеймеры, предупреждения и особенности питания
      const isNotice = /^(?:⚠️|внимание|важно|особенност|предупреждение|питани|диет)/i.test(cleaned);
      if (cleaned.length > 0 && !isNotice) {
        subtitle = cleaned;
        break;
      }
    }
  }

  // 3. Извлечение маршрута (города, соединённые разделителями "→", "->", "↔", "<->")
  let route: string[] | null = null;
  let insideCodeBlock = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      insideCodeBlock = !insideCodeBlock;
      continue;
    }
    if (insideCodeBlock) continue;

    // Пропускаем H1-заголовок, строки таблиц и цитаты
    if (/^\s*#\s+/.test(line)) continue;
    if (trimmed.startsWith('|') || trimmed.startsWith('>')) continue;

    // Проверяем наличие стрелок перехода
    if (/[→↔]|->|<->|⇄/.test(line)) {
      // Убираем маркеры подзаголовков (##, ###) и начальные символы
      const content = line.replace(/^\s*#{1,6}\s+/, '').trim();
      const segments = content
        .split(/(?:->|→|<->|↔|⇄)/)
        .map((s) => cleanMarkdownFormatting(s.replace(/#/g, '')))
        .filter((s) => s.length > 0);

      // Валидация: не менее 2 городов, не длинные повествовательные предложения
      if (segments.length >= 2 && segments.every((s) => s.length <= 60 && !/[.!?]$/.test(s))) {
        route = segments;
        break;
      }
    }
  }

  // 4. Извлечение дат (первый абзац, содержащий дату с русским месяцем и годом)
  let dateFrom: Date | null = null;
  let dateTo: Date | null = null;

  const paragraphs = markdown.split(/\n\s*\n/);
  for (const paragraph of paragraphs) {
    const trimmedPara = paragraph.trim();
    // Пропускаем таблицы и кодовые блоки
    if (trimmedPara.startsWith('|') || trimmedPara.startsWith('```')) continue;

    const parsedDates = parseDatesFromText(trimmedPara);
    if (parsedDates) {
      dateFrom = parsedDates.dateFrom;
      dateTo = parsedDates.dateTo;
      break;
    }
  }

  return {
    title,
    route,
    dateFrom,
    dateTo,
    subtitle,
  };
}

/**
 * Определяет фазу поездки относительно текущей даты.
 * Единственный источник истины для статусов (карточки, секции библиотеки).
 *
 * @param info - Метаданные о поездке (могут быть null, если гайд ещё не распарсен)
 * @param now  - Текущая дата
 * @returns 'upcoming' | 'active' | 'past' | 'unknown' (unknown = даты не распознаны)
 */
export function getTripPhase(
  info: TripInfo | null,
  now: Date = new Date()
): TripCountdownState {
  if (!info?.dateFrom || !info?.dateTo) return 'unknown';

  // Приводим даты к началу календарного дня для корректного подсчёта
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const fromDay = new Date(
    info.dateFrom.getFullYear(),
    info.dateFrom.getMonth(),
    info.dateFrom.getDate()
  ).getTime();
  const toDay = new Date(
    info.dateTo.getFullYear(),
    info.dateTo.getMonth(),
    info.dateTo.getDate()
  ).getTime();

  if (today < fromDay) return 'upcoming';
  if (today <= toDay) return 'active';
  return 'past';
}

export function getTripCountdown(
  info: TripInfo,
  now: Date = new Date()
): TripCountdownResult {
  const state = getTripPhase(info, now);

  if (state === 'unknown') {
    return { label: '', state };
  }

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const fromDay = new Date(
    info.dateFrom!.getFullYear(),
    info.dateFrom!.getMonth(),
    info.dateFrom!.getDate()
  ).getTime();
  const toDay = new Date(
    info.dateTo!.getFullYear(),
    info.dateTo!.getMonth(),
    info.dateTo!.getDate()
  ).getTime();

  // До поездки: "До вылета: N дней/дня/день"
  if (state === 'upcoming') {
    const daysLeft = Math.round((fromDay - today) / MS_PER_DAY);
    return {
      label: `До вылета: ${daysLeft} ${getDaysDeclension(daysLeft)}`,
      state,
    };
  }

  // Поездка идёт: "День X из Y"
  if (state === 'active') {
    const dayX = Math.round((today - fromDay) / MS_PER_DAY) + 1;
    const totalY = Math.round((toDay - fromDay) / MS_PER_DAY) + 1;
    return {
      label: `День ${dayX} из ${totalY}`,
      state,
    };
  }

  // Поездка завершилась
  return {
    label: 'Поездка завершилась',
    state: 'past',
  };
}


// ——— In-memory + localStorage кэш разобранных путеводителей ———
// Единственный кэш на всё приложение. Синхронный fallback в localStorage
// позволяет LibraryScreen в 1-м кадре анимации сразу знать фазу, даты и маршрут
// поездки без ожидания чтения полного Markdown из IndexedDB.
// Инвалидируется после «Обновить гайд» (UpdateGuideModal).
const tripInfoCache = new Map<string, TripInfo>();
const offlineReadyCache = new Map<string, boolean>();
const STORAGE_PREFIX = 'nomadic_trip_info_v1_';

export function getCachedTripInfo(tripCode: string): TripInfo | null {
  if (!tripCode) return null;
  const inMem = tripInfoCache.get(tripCode);
  if (inMem) return inMem;

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${tripCode}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        const restored: TripInfo = {
          title: parsed.title ?? null,
          route: Array.isArray(parsed.route) ? parsed.route : null,
          dateFrom: parsed.dateFrom ? new Date(parsed.dateFrom) : null,
          dateTo: parsed.dateTo ? new Date(parsed.dateTo) : null,
          subtitle: parsed.subtitle ?? null,
        };
        tripInfoCache.set(tripCode, restored);
        return restored;
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return null;
}

export function cacheTripInfo(tripCode: string, info: TripInfo): void {
  if (!tripCode) return;
  tripInfoCache.set(tripCode, info);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(
        `${STORAGE_PREFIX}${tripCode}`,
        JSON.stringify({
          title: info.title,
          route: info.route,
          dateFrom: info.dateFrom ? info.dateFrom.toISOString() : null,
          dateTo: info.dateTo ? info.dateTo.toISOString() : null,
          subtitle: info.subtitle,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }
}

export function invalidateTripInfo(tripCode: string): void {
  if (!tripCode) return;
  tripInfoCache.delete(tripCode);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(`${STORAGE_PREFIX}${tripCode}`);
    } catch {
      // Ignore storage errors
    }
  }
}

export function getCachedOfflineReady(tripCode: string): boolean {
  return offlineReadyCache.get(tripCode) ?? false;
}

export function setCachedOfflineReady(tripCode: string, ready: boolean): void {
  if (!tripCode) return;
  offlineReadyCache.set(tripCode, ready);
}


// ——— Форматирование диапазона дат поездки ———

const MONTHS_RU_SHORT = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'
];

/**
 * Форматирует диапазон дат для карточки: "10–24 окт 2026",
 * с переносом месяца/года при пересечении границы.
 */
export function formatTripDates(from: Date, to: Date): string {
  const d1 = from.getDate();
  const m1 = MONTHS_RU_SHORT[from.getMonth()];
  const y1 = from.getFullYear();
  const d2 = to.getDate();
  const m2 = MONTHS_RU_SHORT[to.getMonth()];
  const y2 = to.getFullYear();

  if (d1 === d2 && from.getMonth() === to.getMonth() && y1 === y2) {
    return `${d1} ${m1} ${y1}`;
  }
  if (from.getMonth() === to.getMonth() && y1 === y2) {
    return `${d1}–${d2} ${m1} ${y1}`;
  }
  if (y1 === y2) {
    return `${d1} ${m1} – ${d2} ${m2} ${y1}`;
  }
  return `${d1} ${m1} ${y1} – ${d2} ${m2} ${y2}`;
}

/**
 * Вычисляет общую длительность поездки в днях (включительно).
 */
export function getTripDurationDays(info: TripInfo | null): number | null {
  if (!info?.dateFrom || !info?.dateTo) return null;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const fromDay = new Date(
    info.dateFrom.getFullYear(),
    info.dateFrom.getMonth(),
    info.dateFrom.getDate()
  ).getTime();
  const toDay = new Date(
    info.dateTo.getFullYear(),
    info.dateTo.getMonth(),
    info.dateTo.getDate()
  ).getTime();
  const diff = Math.round((toDay - fromDay) / MS_PER_DAY) + 1;
  return diff >= 1 ? diff : null;
}

/**
 * Форматирует длительность поездки: "15 дней" или "15 дн." (short).
 */
export function formatTripDuration(days: number, short = false): string {
  if (short) return `${days} дн.`;
  return `${days} ${getDaysDeclension(days)}`;
}

/**
 * Склонение количества точек маршрута: "4 точки маршрута" или "4 точки" (short).
 */
export function formatRoutePointsCount(count: number, short = false): string {
  const abs = Math.abs(count);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  let word = 'точек';
  if (mod100 < 11 || mod100 > 19) {
    if (mod10 === 1) word = 'точка';
    else if (mod10 >= 2 && mod10 <= 4) word = 'точки';
  }
  return short ? `${count} ${word}` : `${count} ${word} маршрута`;
}


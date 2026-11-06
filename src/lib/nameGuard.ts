/**
 * Многоуровневая защита имени путешественника (Name Guard)
 * 1. Белый список символов (только кириллица/латиница, пробел, дефис, 2–24 символа, до 2 слов).
 * 2. Защита от обхода фильтра (гомоглифы латиница↔кириллица, схлопывание повторов букв).
 * 3. Фильтрация нецензурной лексики (RU/EN), оскорблений, спам-паттернов и системных ролей.
 * 4. Извлечение чистого имени из Google-профиля или Email.
 */

export interface NameValidationResult {
  valid: boolean;
  cleaned: string;
  error?: string;
}

// Допустимый формат имени: только буквы (RU/EN), одиночный пробел или дефис между частями
const VALID_NAME_REGEX = /^[a-zA-Zа-яА-ЯёЁ]+(?:[- ][a-zA-Zа-яА-ЯёЁ]+)?$/;

// Карта замены латинских двойников (homoglyphs) и цифр на кириллицу для анти-обхода
const HOMOGLYPH_MAP: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  u: 'и',
  d: 'д',
  g: 'г',
  l: 'л',
  n: 'н',
  r: 'г',
  s: 'с',
  z: 'з',
  '0': 'о',
  '3': 'з',
  '4': 'ч',
  '6': 'б',
};

// Корни обсценной лексики, оскорблений и недопустимых слов (в нормализованном виде)
const BLOCKED_ROOTS_RU = [
  'хуй',
  'хуе',
  'хуи',
  'хуя',
  'хую',
  'хул',
  'пизд',
  'пезд',
  'ебат',
  'ебал',
  'ебан',
  'еблан',
  'ебну',
  'ебуч',
  'уеб',
  'выеб',
  'заеб',
  'наеб',
  'отъеб',
  'отьеб',
  'долбоеб',
  'долбаеб',
  'бляд',
  'блят',
  'бля',
  'сука',
  'сучк',
  'сучар',
  'пидор',
  'пидар',
  'педик',
  'педераст',
  'гандон',
  'гондон',
  'мудак',
  'мудил',
  'мудо',
  'манд',
  'залуп',
  'елда',
  'шалав',
  'шлюх',
  'проститут',
  'дроч',
  'сперм',
  'говн',
  'гавн',
  'дерьм',
  'жопа',
  'жопн',
  'срака',
  'срат',
  'ссат',
  'перд',
  'дебил',
  'дибил',
  'идиот',
  'даун',
  'кретин',
  'тварь',
  'мраз',
  'урод',
  'ублюд',
  'гнида',
  'падла',
  'скотин',
  'чмо',
  'лох',
  'дурак',
  'дура',
  'тупой',
  'тупая',
  'нацист',
  'фашист',
  'гитлер',
];

const BLOCKED_ROOTS_EN = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'retard',
  'idiot',
  'moron',
  'penis',
  'vagina',
  'hitler',
  'nazi',
];

// Системные и зарезервированные имена, которые нельзя занимать вручную
const RESERVED_NAMES = [
  'admin',
  'administrator',
  'moderator',
  'support',
  'system',
  'root',
  'nomadic',
  'админ',
  'администратор',
  'модератор',
  'система',
  'поддержка',
];

/**
 * Приводит строку к каноническому виду для поиска запрещённых корней
 */
function normalizeForCheck(raw: string, toCyrillic: boolean): string {
  const lower = raw.toLowerCase().replace(/ё/g, 'е');
  let mapped = '';
  for (const ch of lower) {
    if (ch === ' ' || ch === '-' || ch === '_') continue;
    mapped += toCyrillic ? HOMOGLYPH_MAP[ch] || ch : ch;
  }
  // Схлопываем подряд идущие одинаковые символы (например, "дураааак" -> "дурак")
  return mapped.replace(/(.)\1+/g, '$1');
}

/**
 * Аккуратно форматирует имя с заглавной буквы каждой части (например, "антон" -> "Антон", "анна-мария" -> "Анна-Мария")
 */
function formatProperName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(/([ -])/)
    .map((part) => {
      if (part === ' ' || part === '-' || !part) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join('');
}

/**
 * Проверяет имя путешественника на корректность и отсутствие нецензурных/оскорбительных слов
 */
export function validateTravelerName(rawInput: string): NameValidationResult {
  const trimmed = rawInput.trim().replace(/\s+/g, ' ');

  if (!trimmed) {
    return {
      valid: false,
      cleaned: '',
      error: 'Введите ваше имя',
    };
  }

  if (trimmed.length < 2) {
    return {
      valid: false,
      cleaned: trimmed,
      error: 'Имя должно содержать минимум 2 буквы',
    };
  }

  if (trimmed.length > 24) {
    return {
      valid: false,
      cleaned: trimmed.slice(0, 24),
      error: 'Имя не должно превышать 24 символа',
    };
  }

  if (!VALID_NAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      cleaned: trimmed,
      error: 'Используйте только буквы (без цифр, спецсимволов и ссылок)',
    };
  }

  // Проверка на бессмысленный повтор одной буквы ("Аааа", "Ыыы")
  const collapsed = trimmed.toLowerCase().replace(/(.)\1{2,}/g, '$1');
  if (collapsed.replace(/[- ]/g, '').length < 2) {
    return {
      valid: false,
      cleaned: trimmed,
      error: 'Пожалуйста, укажите настоящее имя',
    };
  }

  // Проверка на отсутствие гласных (защита от случайного набора согласных вроде "йцкнгш")
  const hasVowel = /[аеёиоуыэюяaeiouy]/i.test(trimmed);
  if (!hasVowel) {
    return {
      valid: false,
      cleaned: trimmed,
      error: 'Пожалуйста, укажите настоящее имя',
    };
  }

  const lowerClean = trimmed.toLowerCase();
  if (RESERVED_NAMES.includes(lowerClean)) {
    return {
      valid: false,
      cleaned: trimmed,
      error: 'Это системное имя зарезервировано',
    };
  }

  const normRu = normalizeForCheck(trimmed, true);
  const normEn = normalizeForCheck(trimmed, false);

  for (const root of BLOCKED_ROOTS_RU) {
    const collapsedRoot = root.replace(/(.)\1+/g, '$1');
    if (normRu.includes(collapsedRoot)) {
      return {
        valid: false,
        cleaned: trimmed,
        error: 'Пожалуйста, укажите корректное имя без оскорблений и нецензурных слов',
      };
    }
  }

  for (const root of BLOCKED_ROOTS_EN) {
    const collapsedRoot = root.replace(/(.)\1+/g, '$1');
    if (normEn.includes(collapsedRoot)) {
      return {
        valid: false,
        cleaned: trimmed,
        error: 'Пожалуйста, укажите корректное имя без оскорблений и нецензурных слов',
      };
    }
  }

  return {
    valid: true,
    cleaned: formatProperName(trimmed),
  };
}

/**
 * Извлекает чистое имя из профиля Google или Email-адреса
 */
export function deriveNameFromAuth(
  displayName?: string | null,
  email?: string | null,
  fallback = 'Путешественник'
): string {
  if (displayName) {
    // Очищаем от лишних символов, оставляем первые 1–2 слова
    const words = displayName
      .replace(/[^a-zA-Zа-яА-ЯёЁ -]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .join(' ');
    const check = validateTravelerName(words);
    if (check.valid) return check.cleaned;
  }

  if (email) {
    const localPart = email.split('@')[0] || '';
    // Превращаем "ivan.petrov_99" -> "Ivan Petrov"
    const cleanedLocal = localPart
      .replace(/[0-9_.-]+/g, ' ')
      .replace(/[^a-zA-Zа-яА-ЯёЁ ]/g, '')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 2)
      .join(' ');
    const check = validateTravelerName(cleanedLocal);
    if (check.valid) return check.cleaned;
  }

  return fallback;
}

/**
 * Безопасный санитайзер для отображения имени в UI (на случай старых/чужих записей в БД)
 */
export function sanitizeDisplayName(
  rawName?: string | null,
  fallback = 'Путешественник'
): string {
  if (!rawName) return fallback;
  const trimmed = rawName.trim();
  if (trimmed === 'Вы' || trimmed === 'Попутчик' || trimmed === 'Путешественник' || trimmed === 'Аноним') {
    return trimmed === 'Аноним' ? fallback : trimmed;
  }
  const result = validateTravelerName(trimmed);
  return result.valid ? result.cleaned : fallback;
}

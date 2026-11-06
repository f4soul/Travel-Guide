import React, { useState, useEffect } from 'react';

export type AvatarStyleId = 'explorer' | 'totem' | 'beam';
// ID пресета — произвольная строка формата `${style}-${variant}` либо 'photo'
export type AvatarPresetId = string;

// Оставляем алиас для обратной совместимости импортов
export type AvatarCategory = AvatarStyleId;

export interface AvatarStyleMeta {
  id: AvatarStyleId;
  label: string;
  shortDesc: string;
}

/**
 * 3 персональные категории процедурных аватаров.
 * Внутри каждой категории аватар генерируется индивидуально из уникального `uid` (seed) пользователя
 * и выбранного индекса вариации (`variant`).
 */
export const AVATAR_STYLE_OPTIONS: AvatarStyleMeta[] = [
  {
    id: 'explorer',
    label: 'Силуэт',
    shortDesc: 'Образ путника',
  },
  {
    id: 'totem',
    label: 'Тотем',
    shortDesc: 'Знак экспедиции',
  },
  {
    id: 'beam',
    label: 'Геометрия',
    shortDesc: 'Стиль Баухаус',
  },
];

interface TravelPalette {
  bg: string;
  jacket: string;
  jacketDark: string;
  silhouette: string;
  accent: string;
}

/**
 * 16 журнальных палитр Nomadic (глубокий ночной фон, выразительная куртка/основа,
 * мягкий светлый силуэт и контрастный акцент экипировки/светила).
 */
const TRAVEL_PALETTES: TravelPalette[] = [
  // 0: Терракотовый каньон
  { bg: '#24140E', jacket: '#EA580C', jacketDark: '#9A3412', silhouette: '#FED7AA', accent: '#FBBF24' },
  // 1: Изумрудный фьорд
  { bg: '#072B23', jacket: '#059669', jacketDark: '#065F46', silhouette: '#D1FAE5', accent: '#FBBF24' },
  // 2: Полуночный индиго
  { bg: '#161436', jacket: '#4F46E5', jacketDark: '#312E81', silhouette: '#E0E7FF', accent: '#F43F5E' },
  // 3: Киото (Пурпур и коралл)
  { bg: '#2D0B45', jacket: '#9333EA', jacketDark: '#581C87', silhouette: '#FCE7F3', accent: '#F43F5E' },
  // 4: Тихоокеанский бриз
  { bg: '#0B2436', jacket: '#0284C7', jacketDark: '#075985', silhouette: '#E0F2FE', accent: '#38BDF8' },
  // 5: Альпийский янтарь
  { bg: '#281908', jacket: '#D97706', jacketDark: '#92400E', silhouette: '#FEF3C7', accent: '#EF4444' },
  // 6: Гранатовый закат
  { bg: '#2D0D16', jacket: '#E11D48', jacketDark: '#881337', silhouette: '#FFE4E6', accent: '#FBBF24' },
  // 7: Северное сияние
  { bg: '#092528', jacket: '#0D9488', jacketDark: '#115E59', silhouette: '#CCFBF1', accent: '#A78BFA' },
  // 8: Патагония (Кобальт и оранж)
  { bg: '#101B33', jacket: '#2563EB', jacketDark: '#1E3A8A', silhouette: '#DBEAFE', accent: '#F97316' },
  // 9: Тайга и кедр
  { bg: '#132615', jacket: '#16A34A', jacketDark: '#14532D', silhouette: '#DCFCE7', accent: '#FACC15' },
  // 10: Марракеш (Шафран и слива)
  { bg: '#281023', jacket: '#DB2777', jacketDark: '#831843', silhouette: '#FEF3C7', accent: '#F97316' },
  // 11: Арктический ледник
  { bg: '#0E2030', jacket: '#0891B2', jacketDark: '#164E63', silhouette: '#CFFAFE', accent: '#FB7185' },
  // 12: Гималайский караван
  { bg: '#22160F', jacket: '#C2410C', jacketDark: '#7C2D12', silhouette: '#FFEDD5', accent: '#34D399' },
  // 13: Лавандовый Прованс
  { bg: '#1D1333', jacket: '#7C3AED', jacketDark: '#4C1D95', silhouette: '#EDE9FE', accent: '#FBBF24' },
  // 14: Коралловый риф
  { bg: '#26101A', jacket: '#F43F5E', jacketDark: '#9F1239', silhouette: '#FFE4E6', accent: '#2DD4BF' },
  // 15: Оливковая Тоскана
  { bg: '#192310', jacket: '#65A30D', jacketDark: '#365314', silhouette: '#ECFCCB', accent: '#F59E0B' },
];

/**
 * Детерминированный многоканальный хеш (FNV-1a + Murmur3 avalanche).
 */
function hashChannel(seed: string, channel: number): number {
  const str = `${(seed || 'nomad').trim()}::ch${channel}`;
  let h = (2166136261 ^ (channel * 0x9e3779b9)) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Детерминированно выбирает категорию по умолчанию для `seed` (`uid`).
 */
export function getDeterministicAvatarPreset(seed?: string | null): AvatarStyleId {
  const styles: AvatarStyleId[] = ['explorer', 'totem', 'beam'];
  const h = hashChannel(seed || 'nomad', 0);
  return styles[h % styles.length];
}

/**
 * Разбирает строковый пресет (например, `'explorer:3'`, `'totem:1'`, `'beam'`, `'photo'`)
 * на базовую категорию `style` и числовой индекс вариации `variant` (`0..N`).
 */
export function parseAvatarPreset(
  preset?: string | null,
  seed?: string | null
): { style: 'photo' | AvatarStyleId; variant: number } {
  if (!preset) {
    return { style: getDeterministicAvatarPreset(seed), variant: 0 };
  }
  const raw = preset.trim();
  if (raw === 'photo') {
    return { style: 'photo', variant: 0 };
  }

  const [head, tail] = raw.split(/[:-]/);
  let style: AvatarStyleId;
  if (head === 'explorer' || head === 'totem' || head === 'beam') {
    style = head;
  } else {
    style = getDeterministicAvatarPreset(seed);
  }

  const parsedVariant = tail !== undefined ? parseInt(tail, 10) : 0;
  const variant = Number.isFinite(parsedVariant) && parsedVariant > 0 ? parsedVariant : 0;

  return { style, variant };
}

/**
 * Форматирует выбранную категорию и индекс вариации в компактную строку для хранения в профиле и заметках.
 */
export function formatAvatarPreset(
  style: 'photo' | AvatarStyleId,
  variant = 0
): string {
  if (style === 'photo') return 'photo';
  const cleanVariant = Math.max(0, Math.floor(variant));
  return cleanVariant > 0 ? `${style}:${cleanVariant}` : style;
}

/**
 * Приводит сохранённый пресет к каноническому виду (`'photo' | 'explorer' | 'explorer:N' | ...`).
 */
export function normalizeAvatarPreset(
  preset?: string | null,
  seed?: string | null
): string {
  const { style, variant } = parseAvatarPreset(preset, seed);
  return formatAvatarPreset(style, variant);
}

/**
 * 1. Процедурный генератор «Силуэт путешественника» (Nomad Explorer).
 * Все 6 архетипов ОБЯЗАТЕЛЬНО имеют головной убор или объёмную причёску (никаких «лысых кругов»):
 * - 0: Альпинист в вязаной шапке-бини с помпоном и штормовым воротником
 * - 1: Исследователь в широкополой панаме Сафари с шейным платком
 * - 2: Штурман со стильной объёмной причёской, в очках-вайфарерах и с лямками рюкзака
 * - 3: Путник в тёплой шапке-докерке с отворотом и объёмном шарфе
 * - 4: Треккер в походной бейсболке с козырьком и флисовым воротом
 * - 5: Полярник в глубоком капюшоне экспедиционной парки
 */
function renderProceduralExplorer(baseSeed: string, variant: number): React.ReactNode {
  const h0 = hashChannel(baseSeed, 101);
  const h1 = hashChannel(baseSeed, 102);
  const h2 = hashChannel(baseSeed, 103);

  // Шаг * 3 взаимно прост с 16, поэтому каждый клик «Другой вариант» гарантированно меняет и образ, и палитру
  const pal = TRAVEL_PALETTES[(h0 + variant * 3) % TRAVEL_PALETTES.length];
  const archetype = (h1 + variant) % 6;
  const backdrop = (h2 + variant) % 4;

  return (
    <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
      {/* Глубокий ночной фон */}
      <rect width="48" height="48" fill={pal.bg} />

      {/* Мягкое атмосферное гало позади силуэта */}
      <circle cx="24" cy="24" r="20" fill={pal.jacket} opacity="0.22" />

      {/* Небесные детали фона */}
      {backdrop === 1 && (
        <>
          <circle cx="10.5" cy="12" r="1.1" fill={pal.silhouette} opacity="0.75" />
          <circle cx="37.5" cy="11" r="1.3" fill={pal.accent} opacity="0.85" />
          <circle cx="12" cy="29" r="0.9" fill={pal.silhouette} opacity="0.5" />
        </>
      )}
      {backdrop === 2 && (
        <>
          <circle cx="36.5" cy="11.5" r="3.2" fill={pal.accent} opacity="0.88" />
          <circle cx="37.9" cy="10.5" r="2.8" fill={pal.bg} />
        </>
      )}
      {backdrop === 3 && (
        <circle
          cx="24"
          cy="24"
          r="19.5"
          fill="none"
          stroke={pal.silhouette}
          strokeWidth="1"
          strokeDasharray="2.5 2.5"
          opacity="0.3"
        />
      )}

      {/* АРХЕТИП 0: Альпинист в шапке-бини с помпоном и высоким воротником */}
      {archetype === 0 && (
        <>
          {/* Плечи куртки */}
          <path d="M9 48 C9 35.5 39 35.5 39 48 Z" fill={pal.jacket} />
          {/* Высокий штормовой воротник */}
          <path d="M16.5 35.5 L31.5 35.5 L33 43 L15 43 Z" rx="2" fill={pal.jacketDark} />
          <path d="M20 35.5 L24 41.5 L28 35.5 Z" fill={pal.accent} />
          {/* Силуэт лица */}
          <circle cx="24" cy="25.5" r="7.2" fill={pal.silhouette} />
          {/* Купол вязаной шапки-бини + помпон + фактурный отворот */}
          <circle cx="24" cy="12.2" r="2.3" fill={pal.accent} />
          <path d="M16.2 22.5 C16.2 13.5 31.8 13.5 31.8 22.5 Z" fill={pal.jacketDark} />
          <rect x="15.2" y="19.8" width="17.6" height="3.8" rx="1.9" fill={pal.accent} />
        </>
      )}

      {/* АРХЕТИП 1: Исследователь в широкополой экспедиционной панаме Сафари */}
      {archetype === 1 && (
        <>
          {/* Плечи и походная куртка */}
          <path d="M9 48 C9 36 39 36 39 48 Z" fill={pal.jacket} />
          {/* Походный шейный платок */}
          <path d="M17.5 36.5 L24 44 L30.5 36.5 Z" fill={pal.accent} />
          {/* Силуэт головы + боковые пряди волос под шляпой */}
          <circle cx="24" cy="25.5" r="7.1" fill={pal.silhouette} />
          <path d="M16.5 22 C16.5 26 18 28 18.5 28.5 L17 22 Z" fill={pal.jacketDark} />
          <path d="M31.5 22 C31.5 26 30 28 29.5 28.5 L31 22 Z" fill={pal.jacketDark} />
          {/* Широкие поля панамы + трапециевидная тулья с сигнальной лентой */}
          <ellipse cx="24" cy="19.2" rx="13" ry="2.8" fill={pal.jacketDark} />
          <path d="M16.5 19.2 L18.5 12.2 C21.5 13 26.5 13 29.5 12.2 L31.5 19.2 Z" fill={pal.jacket} />
          <rect x="17.1" y="17.1" width="13.8" height="2" rx="1" fill={pal.accent} />
        </>
      )}

      {/* АРХЕТИП 2: Штурман с объёмной причёской, в очках-вайфарерах и с рюкзаком */}
      {archetype === 2 && (
        <>
          {/* Плечи и лямки рюкзака */}
          <path d="M9 48 C9 36 39 36 39 48 Z" fill={pal.jacket} />
          <rect x="14.8" y="37.5" width="3.4" height="10.5" rx="1.2" fill={pal.jacketDark} />
          <rect x="29.8" y="37.5" width="3.4" height="10.5" rx="1.2" fill={pal.jacketDark} />
          <rect x="14.8" y="41.5" width="3.4" height="1.6" fill={pal.accent} />
          <rect x="29.8" y="41.5" width="3.4" height="1.6" fill={pal.accent} />
          {/* Силуэт головы */}
          <circle cx="24" cy="25" r="7.4" fill={pal.silhouette} />
          {/* Объёмная скульптурная причёска с высокой волной и боковыми висками */}
          <path
            d="M15.8 25 C15.2 19 17.5 13.2 24.5 13.2 C30.5 13.2 33 17.2 32.2 24.5 C31.2 21.5 28.5 19.5 24 19.8 C19.8 20 17.5 21.8 15.8 25 Z"
            fill={pal.jacketDark}
          />
          <path
            d="M17.5 16.5 C20 13.5 26.5 13 29.5 16 C26 15.2 21 15.8 17.5 16.5 Z"
            fill={pal.accent}
            opacity="0.85"
          />
          {/* Очки-вайфареры */}
          <rect x="17.8" y="22.2" width="5.4" height="3.6" rx="1" fill={pal.bg} />
          <rect x="24.8" y="22.2" width="5.4" height="3.6" rx="1" fill={pal.bg} />
          <line x1="23.2" y1="23.5" x2="24.8" y2="23.5" stroke={pal.bg} strokeWidth="1.4" />
        </>
      )}

      {/* АРХЕТИП 3: Путник в шапке-докерке с отворотом и объёмном шарфе (голова всегда закрыта шапкой!) */}
      {archetype === 3 && (
        <>
          {/* Плечи пальто/куртки */}
          <path d="M9 48 C9 36 39 36 39 48 Z" fill={pal.jacket} />
          {/* Силуэт головы */}
          <circle cx="24" cy="24.2" r="7.3" fill={pal.silhouette} />
          {/* Тёплая шапка-докерка с плотным отворотом и нашивкой (никакой лысой макушки) */}
          <path d="M16.4 21.5 C16.4 13.8 31.6 13.8 31.6 21.5 Z" fill={pal.jacketDark} />
          <rect x="15.6" y="19" width="16.8" height="3.5" rx="1.75" fill={pal.jacket} />
          <rect x="25.5" y="19.8" width="3.8" height="1.8" rx="0.6" fill={pal.accent} />
          {/* Многослойный объёмный шарф вокруг шеи со свободным концом */}
          <rect x="14.5" y="30.5" width="19" height="6.2" rx="3.1" fill={pal.accent} />
          <path d="M16 33.5 L32 33.5" stroke={pal.jacketDark} strokeWidth="1.1" opacity="0.35" />
          <rect x="25.2" y="34" width="5" height="10.5" rx="2.3" fill={pal.jacketDark} />
        </>
      )}

      {/* АРХЕТИП 4: Треккер в походной кепке с козырьком и наушниками */}
      {archetype === 4 && (
        <>
          {/* Плечи и V-образный ворот анорака */}
          <path d="M9 48 C9 36 39 36 39 48 Z" fill={pal.jacket} />
          <path d="M18 36.5 L24 44 L30 36.5 Z" fill={pal.jacketDark} />
          {/* Дужки походных наушников на шее */}
          <rect x="16.5" y="33.2" width="4.2" height="3.6" rx="1.8" fill={pal.accent} />
          <rect x="27.3" y="33.2" width="4.2" height="3.6" rx="1.8" fill={pal.accent} />
          {/* Силуэт головы и волос сзади */}
          <circle cx="24" cy="24.8" r="7.2" fill={pal.silhouette} />
          <path d="M16.6 21.5 C16.2 24.5 16.8 27 18.2 28.5 L18.2 21.5 Z" fill={pal.jacketDark} />
          {/* Купол бейсболки + выступающий козырёк */}
          <path d="M16.5 21.2 C16.5 13.6 31.2 13.6 31.2 21.2 Z" fill={pal.jacketDark} />
          <path d="M16.2 19.5 L34.8 19.5 C35.5 19.5 35.5 21.8 33.2 21.8 L16.2 21.8 Z" fill={pal.accent} />
        </>
      )}

      {/* АРХЕТИП 5: Полярник в глубоком штормовом капюшоне парки */}
      {archetype === 5 && (
        <>
          {/* Плечи парки */}
          <path d="M8.5 48 C8.5 35 39.5 35 39.5 48 Z" fill={pal.jacket} />
          {/* Внешний купол штормового капюшона, полностью обрамляющий голову */}
          <path d="M13 38 C11.5 26 14 13 24 13 C34 13 36.5 26 35 38 Z" fill={pal.jacketDark} />
          {/* Внутренняя ветрозащитная опушка капюшона */}
          <circle cx="24" cy="25" r="8.6" fill={pal.accent} />
          {/* Силуэт лица и чёлки внутри капюшона */}
          <circle cx="24" cy="25.2" r="6.8" fill={pal.silhouette} />
          <path d="M17.5 22.5 C18.5 17.5 29.5 17.5 30.5 22.5 C27.5 20.2 20.5 20.2 17.5 22.5 Z" fill={pal.jacketDark} />
          {/* Высокий клапан парки на подбородке */}
          <rect x="17.5" y="31.5" width="13" height="6.5" rx="2.5" fill={pal.jacket} />
          <line x1="24" y1="31.5" x2="24" y2="48" stroke={pal.jacketDark} strokeWidth="1.6" />
        </>
      )}
    </svg>
  );
}

/**
 * 2. Процедурный генератор «Тотем экспедиции» (Expedition Totem).
 * Строго использует 4 утверждённых сюжета:
 * - 0: Горные пики и многослойные хребты с солнцем или луной
 * - 1: Маяк на скале с лучом света и морскими волнами
 * - 2: Походный костёр в хвойном лесу под звёздами
 * - 3: Японские врата Тории и силуэты пагод
 */
function renderProceduralTotem(baseSeed: string, variant: number): React.ReactNode {
  const h0 = hashChannel(baseSeed, 201);
  const h1 = hashChannel(baseSeed, 202);
  const h2 = hashChannel(baseSeed, 203);

  const pal = TRAVEL_PALETTES[(h0 + 5 + variant * 5) % TRAVEL_PALETTES.length];
  const scene = (h1 + variant) % 4;
  const sunX = 14 + ((h2 + variant * 7) % 20);
  const isMoon = ((h2 + variant) % 2) === 1;

  return (
    <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
      <rect width="48" height="48" fill={pal.bg} />

      {/* СЮЖЕТ 0: Горные пики и многослойные хребты с солнцем или луной */}
      {scene === 0 && (
        <>
          {/* Звёзды и светило (солнце или полумесяц) */}
          <circle cx="10" cy="11" r="1" fill={pal.silhouette} opacity="0.65" />
          <circle cx="39" cy="10" r="1.1" fill={pal.silhouette} opacity="0.7" />
          <circle cx={sunX} cy="14.5" r="7.5" fill={pal.accent} opacity="0.2" />
          <circle cx={sunX} cy="14.5" r="5.2" fill={pal.accent} opacity="0.92" />
          {isMoon && <circle cx={sunX + 2.2} cy="13.2" r="4.4" fill={pal.bg} />}
          {/* Дальний хребет */}
          <path d="M-4 48 L11 23 L24 35 L36 21 L52 48 Z" fill={pal.jacket} opacity="0.45" />
          {/* Средний пик со снежной шапкой */}
          <path d="M-2 48 L15 22 L32 48 Z" fill={pal.jacket} opacity="0.92" />
          <path d="M15 22 L11.2 27.8 L15 26.2 L18.8 27.8 Z" fill={pal.silhouette} opacity="0.9" />
          {/* Передний главный пик */}
          <path d="M18 48 L35 20 L52 48 Z" fill={pal.jacketDark} />
          <path d="M35 20 L30.8 26.8 L35 25 L39.2 26.8 Z" fill={pal.silhouette} opacity="0.95" />
        </>
      )}

      {/* СЮЖЕТ 1: Маяк на скале и морские волны */}
      {scene === 1 && (
        <>
          {/* Звёздное небо и двойной луч прожектора маяка */}
          <circle cx="38" cy="10" r="1.2" fill={pal.silhouette} opacity="0.8" />
          <circle cx="29" cy="7.5" r="0.9" fill={pal.silhouette} opacity="0.55" />
          <polygon points="16,14 48,5 48,21" fill={pal.accent} opacity="0.28" />
          <polygon points="16,14 48,9 48,17" fill={pal.accent} opacity="0.45" />
          {/* Башня маяка на утёсе */}
          <path d="M11.5 34 L13 15.5 L18 15.5 L19.5 34 Z" fill={pal.silhouette} />
          <path d="M12.3 21 L18.7 21 L19.1 26 L11.9 26 Z" fill={pal.accent} />
          {/* Фонарная комната и купол маяка */}
          <rect x="12.2" y="12.5" width="6.6" height="3" rx="0.8" fill={pal.accent} />
          <path d="M11.5 12.8 L15.5 8.5 L19.5 12.8 Z" fill={pal.jacketDark} />
          {/* Скалистый мыс слева */}
          <path d="M0 33 L19 32 L24 42 L0 42 Z" fill={pal.jacketDark} />
          {/* Многослойные морские волны внизу */}
          <path d="M0 38 Q8 34 16 38 T32 38 T48 38 L48 48 L0 48 Z" fill={pal.jacket} />
          <path d="M0 42.5 Q10 39 20 42.5 T40 42.5 T48 42.5 L48 48 L0 48 Z" fill={pal.jacketDark} />
          <path
            d="M4 40.5 Q12 37.5 20 40.5 T36 40.5"
            fill="none"
            stroke={pal.silhouette}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.7"
          />
        </>
      )}

      {/* СЮЖЕТ 2: Походный костёр в хвойном лесу под звёздами */}
      {scene === 2 && (
        <>
          {/* Ночное небо со звёздами и искрами костра */}
          <circle cx="14" cy="9" r="1.1" fill={pal.silhouette} opacity="0.75" />
          <circle cx="34" cy="8.5" r="1.2" fill={pal.silhouette} opacity="0.8" />
          <circle cx="24" cy="11" r="1.1" fill={pal.accent} opacity="0.9" />
          <circle cx="21" cy="15.5" r="0.9" fill={pal.accent} opacity="0.75" />
          <circle cx="27.5" cy="14" r="0.8" fill={pal.silhouette} opacity="0.8" />
          {/* Силуэты хвойного леса по краям */}
          <polygon points="-2,42 8,17 18,42" fill={pal.jacketDark} opacity="0.85" />
          <polygon points="0,42 9,23 18,42" fill={pal.jacket} opacity="0.7" />
          <polygon points="30,42 40,16 50,42" fill={pal.jacketDark} opacity="0.85" />
          <polygon points="30,42 39,22 48,42" fill={pal.jacket} opacity="0.7" />
          {/* Мягкое тепловое свечение вокруг костра */}
          <circle cx="24" cy="32" r="11" fill={pal.accent} opacity="0.2" />
          {/* Внешнее и внутреннее пламя костра */}
          <path
            d="M24 18 C17.5 25 16.5 31.5 20.5 36.5 C22.5 38.5 25.5 38.5 27.5 36.5 C31.5 31.5 30.5 25 24 18 Z"
            fill={pal.accent}
          />
          <path
            d="M24 23.5 C20.5 28 20 32.5 22.2 35.8 C23.3 37 24.7 37 25.8 35.8 C28 32.5 27.5 28 24 23.5 Z"
            fill={pal.silhouette}
          />
          {/* Скрещённые поленья и земля */}
          <rect x="14" y="38.5" width="20" height="8" fill={pal.bg} />
          <path d="M0 40 L48 40 L48 48 L0 48 Z" fill={pal.jacketDark} />
          <line x1="16" y1="41.5" x2="32" y2="36.5" stroke={pal.silhouette} strokeWidth="2.6" strokeLinecap="round" />
          <line x1="16" y1="36.5" x2="32" y2="41.5" stroke={pal.jacket} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}

      {/* СЮЖЕТ 3: Японские врата Тории и силуэты пагод */}
      {scene === 3 && (
        <>
          {/* Крупный диск восходящего солнца */}
          <circle cx="24" cy="24" r="13.5" fill={pal.jacket} opacity="0.82" />
          {/* Силуэт дальних гор и ярусной пагоды справа */}
          <path d="M0 37 Q14 30 28 35 T48 32 L48 40 L0 40 Z" fill={pal.jacketDark} opacity="0.6" />
          <path d="M35 25 L41 25 L39.5 23 L36.5 23 Z" fill={pal.jacketDark} />
          <path d="M34 28.5 L42 28.5 L40.2 26.2 L35.8 26.2 Z" fill={pal.jacketDark} />
          {/* Врата Тории (верхняя изогнутая перекладина камисаги, балка нуки и колонны) */}
          <path
            d="M9 16.5 Q24 21 39 16.5"
            stroke={pal.accent}
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <line x1="13" y1="21.5" x2="35" y2="21.5" stroke={pal.silhouette} strokeWidth="2.1" strokeLinecap="round" />
          <line x1="24" y1="18.2" x2="24" y2="21.5" stroke={pal.accent} strokeWidth="2" />
          <line x1="15.5" y1="18" x2="15.5" y2="38" stroke={pal.accent} strokeWidth="2.5" />
          <line x1="32.5" y1="18" x2="32.5" y2="38" stroke={pal.accent} strokeWidth="2.5" />
          {/* Водная гладь и дорожка отражений */}
          <path d="M0 37.5 L48 37.5 L48 48 L0 48 Z" fill={pal.jacketDark} />
          <line x1="19" y1="40.5" x2="29" y2="40.5" stroke={pal.accent} strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />
          <line x1="21" y1="43.5" x2="27" y2="43.5" stroke={pal.silhouette} strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
        </>
      )}
    </svg>
  );
}

/**
 * 3. Процедурный генератор «Геометрия Баухаус» (Bauhaus Beam).
 * Дружелюбные геометрические персонажи с минималистичными глазами и улыбкой.
 */
function renderProceduralBeam(baseSeed: string, variant: number): React.ReactNode {
  const h0 = hashChannel(baseSeed, 301);
  const h1 = hashChannel(baseSeed, 302);
  const h2 = hashChannel(baseSeed, 303);

  const pal = TRAVEL_PALETTES[(h0 + 10 + variant * 3) % TRAVEL_PALETTES.length];
  const tx = ((h1 + variant * 2) % 7) - 3;
  const ty = (((h1 >>> 4) + variant) % 7) - 3;
  const rot = ((h2 + variant * 5) % 12) * 30 + 18;
  const rx = 11 + ((h2 + variant * 3) % 8);
  const eyeStyle = ((h2 >>> 4) + variant) % 3;
  const mouthStyle = ((h2 >>> 6) + variant) % 2;
  const tilt = (((h2 >>> 8) + variant) % 5) * 3 - 6;

  return (
    <svg viewBox="0 0 36 36" className="w-full h-full block" aria-hidden="true">
      <rect width="36" height="36" fill={pal.jacketDark} />
      {/* Декоративный акцентный круг Баухаус на втором плане */}
      <circle cx={variant % 2 === 0 ? 7 : 29} cy="8" r="6" fill={pal.accent} opacity="0.45" />
      <rect
        x="0"
        y="0"
        width="36"
        height="36"
        transform={`translate(${tx} ${ty}) rotate(${rot} 18 18)`}
        fill={pal.jacket}
        rx={rx}
      />
      <g transform={`translate(1 1) rotate(${tilt} 18 18)`}>
        {eyeStyle === 0 && (
          <>
            <circle cx="13" cy="15" r="1.7" fill="#FFFFFF" />
            <circle cx="23" cy="15" r="1.7" fill="#FFFFFF" />
          </>
        )}
        {eyeStyle === 1 && (
          <>
            <rect x="11.5" y="13.5" width="2.3" height="3.3" rx="1.1" fill="#FFFFFF" />
            <rect x="22.2" y="13.5" width="2.3" height="3.3" rx="1.1" fill="#FFFFFF" />
          </>
        )}
        {eyeStyle === 2 && (
          <>
            <path
              d="M11.2 15.5 Q13 13.2 14.8 15.5"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M21.2 15.5 Q23 13.2 24.8 15.5"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              fill="none"
              strokeLinecap="round"
            />
          </>
        )}
        {mouthStyle === 0 ? (
          <path d="M13,21 a1,0.72 0 0,0 10,0" fill="#FFFFFF" />
        ) : (
          <path
            d="M14 20.5 c2 2 6 2 8 0"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            fill="none"
            strokeLinecap="round"
          />
        )}
      </g>
    </svg>
  );
}

export function renderAvatarPresetSvg(
  presetId: string,
  seed?: string | null
): React.ReactNode {
  const effectiveSeed = (seed || 'nomad').trim();
  const { style, variant } = parseAvatarPreset(presetId, effectiveSeed);

  if (style === 'totem') {
    return renderProceduralTotem(effectiveSeed, variant);
  }
  if (style === 'beam') {
    return renderProceduralBeam(effectiveSeed, variant);
  }
  return renderProceduralExplorer(effectiveSeed, variant);
}

interface TravelerAvatarProps {
  photoUrl?: string | null;
  preset?: AvatarPresetId | null;
  seed?: string | null;
  alt?: string;
  className?: string;
  roundedClassName?: string;
}

export const TravelerAvatar: React.FC<TravelerAvatarProps> = ({
  photoUrl,
  preset,
  seed,
  alt = 'Аватар путешественника',
  className = 'w-9 h-9',
  roundedClassName = 'rounded-xl',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const parsed = parseAvatarPreset(preset, seed);
  const wantsPhoto = !preset || parsed.style === 'photo';
  const showPhoto = Boolean(wantsPhoto && photoUrl && !imgFailed);

  const presetToRender =
    parsed.style === 'photo'
      ? formatAvatarPreset(getDeterministicAvatarPreset(seed), parsed.variant)
      : formatAvatarPreset(parsed.style, parsed.variant);

  return (
    <div
      className={`relative overflow-hidden shrink-0 select-none ring-1 ring-black/10 dark:ring-white/10 ${roundedClassName} ${className}`}
    >
      {showPhoto ? (
        <img
          src={photoUrl!}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
        />
      ) : (
        renderAvatarPresetSvg(presetToRender, seed)
      )}
    </div>
  );
};

import { HeaderItem } from '../store/useUiStore';
import { Note, Bookmark } from '../store/useDataStore';

export interface ResolvedSection {
  header: HeaderItem | null;
  resolvedId: string;
  resolvedTitle: string;
  breadcrumb: string;
  isOrphan: boolean;
  matchType:
    | 'exact-id'
    | 'flat-id'
    | 'title-exact'
    | 'title-and-parent'
    | 'legacy-index-matched'
    | 'fuzzy-title'
    | 'orphan';
}

export interface GroupedSectionNotes {
  sectionId: string;
  originalSectionId: string;
  displayTitle: string;
  parentTitle?: string;
  category: string;
  breadcrumb: string;
  isOrphan: boolean;
  notes: Note[];
  count: number;
  latestTime: number;
  lastNoteText: string;
  attachmentsCount: number;
  headerIndex: number;
}

const normTitleCache = new Map<string, string>();

/**
 * Normalizes text for resilient comparisons across punctuation, casing and extra spaces.
 */
export function normalizeTitle(str?: string | null): string {
  if (!str) return '';
  const cached = normTitleCache.get(str);
  if (cached !== undefined) return cached;

  const normalized = str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

  if (normTitleCache.size > 4000) {
    normTitleCache.clear();
  }
  normTitleCache.set(str, normalized);
  return normalized;
}

interface IndexedHeader {
  header: HeaderItem;
  index: number;
  normTitle: string;
  normParent: string;
  tokens: Set<string>;
}

interface HeaderLookupIndex {
  byId: Map<string, HeaderItem>;
  byFlatId: Map<string, HeaderItem>;
  byNormTitle: Map<string, IndexedHeader[]>;
  items: IndexedHeader[];
}

const headerIndexCache = new WeakMap<HeaderItem[], HeaderLookupIndex>();

function getHeaderIndex(headers: HeaderItem[]): HeaderLookupIndex {
  const existing = headerIndexCache.get(headers);
  if (existing) return existing;

  const byId = new Map<string, HeaderItem>();
  const byFlatId = new Map<string, HeaderItem>();
  const byNormTitle = new Map<string, IndexedHeader[]>();
  const items: IndexedHeader[] = [];

  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (!byId.has(h.id)) {
      byId.set(h.id, h);
    }
    if (h.flatId && !byFlatId.has(h.flatId)) {
      byFlatId.set(h.flatId, h);
    }
    const normTitle = normalizeTitle(h.title);
    const normParent = normalizeTitle(h.parentTitle);
    const tokens = new Set(normTitle ? normTitle.split(' ').filter(Boolean) : []);
    const indexed: IndexedHeader = {
      header: h,
      index: i,
      normTitle,
      normParent,
      tokens,
    };
    items.push(indexed);

    if (normTitle) {
      const bucket = byNormTitle.get(normTitle);
      if (bucket) {
        bucket.push(indexed);
      } else {
        byNormTitle.set(normTitle, [indexed]);
      }
    }
  }

  const built: HeaderLookupIndex = { byId, byFlatId, byNormTitle, items };
  headerIndexCache.set(headers, built);
  return built;
}

/**
 * Resolves a note to the most accurate heading currently present in the guide.
 * Prevents notes from being displaced when chapters are reordered, deleted or edited.
 */
export function resolveNoteSection(
  note: { sectionId: string; title: string; parentTitle?: string | null },
  headers: HeaderItem[]
): ResolvedSection {
  const normTitle = normalizeTitle(note.title);
  const normParent = normalizeTitle(note.parentTitle);
  const isLegacyIndex = /^section-\d+$/i.test(note.sectionId);
  const idx = getHeaderIndex(headers);

  // 1. Exact non-legacy ID match (highest confidence if not a displaced positional index)
  if (!isLegacyIndex && note.sectionId) {
    const exactHeader = idx.byId.get(note.sectionId);
    if (exactHeader) {
      return {
        header: exactHeader,
        resolvedId: exactHeader.id,
        resolvedTitle: exactHeader.title,
        breadcrumb: exactHeader.breadcrumb || '',
        isOrphan: false,
        matchType: 'exact-id',
      };
    }

    // Also check flatId (if saved without parent prefix)
    const flatHeader = idx.byFlatId.get(note.sectionId);
    if (flatHeader) {
      return {
        header: flatHeader,
        resolvedId: flatHeader.id,
        resolvedTitle: flatHeader.title,
        breadcrumb: flatHeader.breadcrumb || '',
        isOrphan: false,
        matchType: 'flat-id',
      };
    }
  }

  // 2. Title matching across all headers in the current guide
  if (normTitle) {
    const titleMatches = idx.byNormTitle.get(normTitle);

    if (titleMatches && titleMatches.length === 1) {
      const match = titleMatches[0].header;
      return {
        header: match,
        resolvedId: match.id,
        resolvedTitle: match.title,
        breadcrumb: match.breadcrumb || '',
        isOrphan: false,
        matchType: 'title-exact',
      };
    }

    if (titleMatches && titleMatches.length > 1) {
      // If multiple sections share the same title (e.g. "Где поесть", "День 1"),
      // prioritize the one whose parentTitle matches.
      if (normParent) {
        const parentMatch = titleMatches.find((item) => item.normParent === normParent);
        if (parentMatch) {
          const match = parentMatch.header;
          return {
            header: match,
            resolvedId: match.id,
            resolvedTitle: match.title,
            breadcrumb: match.breadcrumb || '',
            isOrphan: false,
            matchType: 'title-and-parent',
          };
        }
      }

      // If note.sectionId matched a flatId or legacyId among duplicate titles
      const subMatch = titleMatches.find(
        (item) =>
          item.header.id === note.sectionId ||
          item.header.flatId === note.sectionId ||
          item.header.legacyId === note.sectionId
      );
      if (subMatch) {
        const match = subMatch.header;
        return {
          header: match,
          resolvedId: match.id,
          resolvedTitle: match.title,
          breadcrumb: match.breadcrumb || '',
          isOrphan: false,
          matchType: 'title-exact',
        };
      }

      // Старые ID дедупликации: "<базовый слаг>-N" => (N+1)-е вхождение по порядку документа
      const dupSuffix = note.sectionId?.match(/^(.+)-(\d+)$/);
      if (dupSuffix && !isLegacyIndex) {
        const occurrence = parseInt(dupSuffix[2], 10) + 1;
        if (normalizeTitle(dupSuffix[1]) === normTitle && occurrence < titleMatches.length) {
          const match = titleMatches[occurrence]?.header;
          if (match) {
            return {
              header: match,
              resolvedId: match.id,
              resolvedTitle: match.title,
              breadcrumb: match.breadcrumb || '',
              isOrphan: false,
              matchType: 'title-exact',
            };
          }
        }
      }

      // Default to the first occurrence if no parent disambiguation was possible
      const firstMatch = titleMatches[0].header;
      return {
        header: firstMatch,
        resolvedId: firstMatch.id,
        resolvedTitle: firstMatch.title,
        breadcrumb: firstMatch.breadcrumb || '',
        isOrphan: false,
        matchType: 'title-exact',
      };
    }
  }

  // 3. Legacy positional index check (e.g. "section-15")
  // CRITICAL SAFEGUARD: only link by positional index IF the header title actually matches!
  if (isLegacyIndex) {
    const matchIndex = parseInt(note.sectionId.replace(/^section-/i, ''), 10);
    const candidate = idx.items[matchIndex];
    if (candidate && candidate.normTitle === normTitle) {
      const match = candidate.header;
      return {
        header: match,
        resolvedId: match.id,
        resolvedTitle: match.title,
        breadcrumb: match.breadcrumb || '',
        isOrphan: false,
        matchType: 'legacy-index-matched',
      };
    }
  }

  // 4. Fuzzy title match (token-based, no false "День 1" ⊂ "День 12")
  if (normTitle && normTitle.length >= 4) {
    const noteTokens = new Set(normTitle.split(' ').filter(Boolean));
    if (noteTokens.size > 0) {
      const isSubset = (smallSet: Set<string>, bigSet: Set<string>): boolean => {
        if (smallSet.size === 0 || smallSet.size > bigSet.size) return false;
        for (const t of smallSet) {
          if (!bigSet.has(t)) return false;
        }
        return true;
      };

      let fuzzyMatch: HeaderItem | null = null;
      let fuzzyCount = 0;
      for (let i = 0; i < idx.items.length; i++) {
        const item = idx.items[i];
        if (!item.normTitle || item.normTitle === normTitle) continue;
        const matched =
          noteTokens.size <= item.tokens.size
            ? isSubset(noteTokens, item.tokens)
            : isSubset(item.tokens, noteTokens);
        if (matched) {
          fuzzyMatch = item.header;
          fuzzyCount++;
          if (fuzzyCount > 1) break;
        }
      }

      if (fuzzyCount === 1 && fuzzyMatch) {
        return {
          header: fuzzyMatch,
          resolvedId: fuzzyMatch.id,
          resolvedTitle: fuzzyMatch.title,
          breadcrumb: fuzzyMatch.breadcrumb || '',
          isOrphan: false,
          matchType: 'fuzzy-title',
        };
      }
    }
  }

  // 5. Section was deleted or heavily rewritten -> mark as Orphan
  return {
    header: null,
    resolvedId: note.sectionId ? `orphan_${note.sectionId}` : `orphan_${normTitle}`,
    resolvedTitle: note.title || 'Без названия',
    breadcrumb: note.parentTitle ? `${note.parentTitle} (ранее)` : '',
    isOrphan: true,
    matchType: 'orphan',
  };
}

/**
 * Resolves a bookmark to the most accurate heading currently in the guide.
 */
export function resolveBookmarkSection(
  bookmark: Bookmark,
  headers: HeaderItem[]
): ResolvedSection {
  const sectionId = bookmark.sectionId || bookmark.id.split('_')[0];
  return resolveNoteSection({ sectionId, title: bookmark.title }, headers);
}

/**
 * Determines the primary chapter level (H1 or H2) from the guide headers.
 */
function getGuideChapterLevel(headers: HeaderItem[]): { chapterLevel: number; hasSoloTitleH1: boolean } {
  const contentHeaders = headers.filter((h) => h.level <= 3);
  if (!contentHeaders || contentHeaders.length === 0) {
    return { chapterLevel: 1, hasSoloTitleH1: false };
  }

  const h1Count = contentHeaders.filter((h) => h.level === 1).length;
  const h2Count = contentHeaders.filter((h) => h.level === 2).length;

  if (h1Count > 1) {
    return { chapterLevel: 1, hasSoloTitleH1: false };
  }
  if (h1Count === 1 && h2Count > 0) {
    return { chapterLevel: 2, hasSoloTitleH1: true };
  }
  return { chapterLevel: Math.min(...contentHeaders.map((h) => h.level)), hasSoloTitleH1: false };
}

/**
 * Resolves the root category / city name for a section based on heading hierarchy.
 */
function resolveSectionCategory(
  header: HeaderItem | null | undefined,
  headers: HeaderItem[],
  parentTitle?: string | null,
  isOrphan?: boolean
): string {
  if (isOrphan || !header) {
    if (parentTitle) {
      const norm = normalizeTitle(parentTitle);
      const match = headers.find((h) => normalizeTitle(h.title) === norm);
      if (match) return match.title;
      return parentTitle;
    }
    return 'Вне гида';
  }

  const { chapterLevel, hasSoloTitleH1 } = getGuideChapterLevel(headers);

  // If this header itself is at or above chapter level
  if (header.level <= chapterLevel) {
    if (hasSoloTitleH1 && header.level === 1) {
      return 'Введение';
    }
    return header.title || 'Введение';
  }

  // Header is a deeper section (H2/H3/H4) -> find closest preceding chapter header
  const idx = headers.indexOf(header);
  if (idx !== -1) {
    for (let i = idx - 1; i >= 0; i--) {
      const prev = headers[i];
      if (prev.level <= chapterLevel) {
        if (hasSoloTitleH1 && prev.level === 1) {
          return 'Введение';
        }
        return prev.title || 'Введение';
      }
    }
  }

  // Fallback to parentTitle if available
  if (parentTitle) {
    return parentTitle;
  }

  return 'Введение';
}

/**
 * Formats a raw heading title into a clean, concise category label (e.g. for chips).
 * Strips numeric prefixes ("8. "), chapter descriptors ("Город №3 — "),
 * and parenthetical notes (" (финальная часть маршрута)").
 *
 * Example: "8. Город №3 — Чэнду (финальная часть маршрута)" -> "Чэнду"
 * Example: "2. Сиань (3 дня)" -> "Сиань"
 */
export function formatCategoryLabel(rawTitle: string): string {
  if (!rawTitle) return '';
  if (rawTitle === 'Вне гида' || rawTitle === 'Введение' || rawTitle === 'Все') {
    return rawTitle;
  }

  let clean = rawTitle.trim();

  // 1. Strip leading chapter/list numbering: e.g. "8. ", "8) "
  clean = clean.replace(/^\s*\d+[.)]\s*/, '');

  // 2. Strip standard prefixes like "Город №3 — ", "Глава 1: ", "День 2 - "
  clean = clean.replace(/^(?:Город|Часть|Глава|День|Раздел)\s*(?:№\s*\d+|\d+)?\s*[-—–:]\s*/i, '');

  // 3. Strip trailing parentheticals: e.g. " (финальная часть маршрута)", " (3 дня)"
  clean = clean.replace(/\s*\([^)]*\)$/, '');

  // 4. If there is still a dash (e.g. "Чунцин — столица Сычуани"), take the first short part if meaningful
  if (/[-—–]/.test(clean)) {
    const parts = clean.split(/[-—–]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1 && parts[0].length >= 2 && parts[0].length <= 20) {
      clean = parts[0];
    }
  }

  clean = clean.trim();
  return clean || rawTitle;
}

/**
 * Groups notes by their resolved section, correctly clustering displaced notes
 * under their real headers and separating true orphans.
 */
export function groupNotesByResolvedSection(
  notes: Note[],
  headers: HeaderItem[]
): GroupedSectionNotes[] {
  const map = new Map<string, GroupedSectionNotes>();

  for (const note of notes) {
    const resolved = resolveNoteSection(note, headers);
    const key = resolved.resolvedId;

    let group = map.get(key);
    if (!group) {
      const headerIdx = resolved.header ? headers.indexOf(resolved.header) : 999999;
      const category = resolveSectionCategory(
        resolved.header,
        headers,
        resolved.header?.parentTitle || note.parentTitle || undefined,
        resolved.isOrphan
      );
      const newGroup: GroupedSectionNotes = {
        sectionId: resolved.resolvedId,
        originalSectionId: note.sectionId,
        displayTitle: resolved.resolvedTitle,
        parentTitle: resolved.header?.parentTitle || note.parentTitle || undefined,
        category,
        breadcrumb: resolved.breadcrumb || (category !== 'Вне гида' && category !== resolved.resolvedTitle ? category : ''),
        isOrphan: resolved.isOrphan,
        notes: [],
        count: 0,
        latestTime: 0,
        lastNoteText: '',
        attachmentsCount: 0,
        headerIndex: headerIdx,
      };
      group = newGroup;
      map.set(key, newGroup);
    }

    group.notes.push(note);
    group.count++;
    if (note.createdAt > group.latestTime) {
      group.latestTime = note.createdAt;
      group.lastNoteText = note.text;
      group.attachmentsCount = note.attachments?.length || 0;
    }
  }

  return Array.from(map.values());
}

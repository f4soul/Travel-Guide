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
  breadcrumb: string;
  isOrphan: boolean;
  notes: Note[];
  count: number;
  latestTime: number;
  lastNoteText: string;
  attachmentsCount: number;
  headerIndex: number;
}

/**
 * Normalizes text for resilient comparisons across punctuation, casing and extra spaces.
 */
export function normalizeTitle(str?: string | null): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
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

  // 1. Exact non-legacy ID match (highest confidence if not a displaced positional index)
  if (!isLegacyIndex && note.sectionId) {
    const exactHeader = headers.find((h) => h.id === note.sectionId);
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
    const flatHeader = headers.find((h) => h.flatId && h.flatId === note.sectionId);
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
    const titleMatches = headers.filter((h) => normalizeTitle(h.title) === normTitle);

    if (titleMatches.length === 1) {
      const match = titleMatches[0];
      return {
        header: match,
        resolvedId: match.id,
        resolvedTitle: match.title,
        breadcrumb: match.breadcrumb || '',
        isOrphan: false,
        matchType: 'title-exact',
      };
    }

    if (titleMatches.length > 1) {
      // If multiple sections share the same title (e.g. "Где поесть", "День 1"),
      // prioritize the one whose parentTitle matches.
      if (normParent) {
        const parentMatch = titleMatches.find(
          (h) => normalizeTitle(h.parentTitle) === normParent
        );
        if (parentMatch) {
          return {
            header: parentMatch,
            resolvedId: parentMatch.id,
            resolvedTitle: parentMatch.title,
            breadcrumb: parentMatch.breadcrumb || '',
            isOrphan: false,
            matchType: 'title-and-parent',
          };
        }
      }

      // If note.sectionId matched a flatId or legacyId among duplicate titles
      const subMatch = titleMatches.find(
        (h) => h.id === note.sectionId || h.flatId === note.sectionId || h.legacyId === note.sectionId
      );
      if (subMatch) {
        return {
          header: subMatch,
          resolvedId: subMatch.id,
          resolvedTitle: subMatch.title,
          breadcrumb: subMatch.breadcrumb || '',
          isOrphan: false,
          matchType: 'title-exact',
        };
      }

      // Старые ID дедупликации: "<базовый слаг>-N" => (N+1)-е вхождение по порядку документа
      const dupSuffix = note.sectionId?.match(/^(.+)-(\d+)$/);
      if (dupSuffix && !isLegacyIndex) {
        const occurrence = parseInt(dupSuffix[2], 10) + 1;
        if (normalizeTitle(dupSuffix[1]) === normTitle && occurrence < titleMatches.length) {
          const ordered = [...titleMatches].sort(
            (a, b) => headers.indexOf(a) - headers.indexOf(b)
          );
          const match = ordered[occurrence];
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
      const firstMatch = titleMatches[0];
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
    const candidate = headers[matchIndex];
    if (candidate && normalizeTitle(candidate.title) === normTitle) {
      return {
        header: candidate,
        resolvedId: candidate.id,
        resolvedTitle: candidate.title,
        breadcrumb: candidate.breadcrumb || '',
        isOrphan: false,
        matchType: 'legacy-index-matched',
      };
    }
    // If candidate title does NOT match, do NOT blindly attach to whatever happens
    // to be at that position now! Proceed to fuzzy matching or orphan resolution.
  }

  // 4. Fuzzy title match (token-based, no false "День 1" ⊂ "День 12")
  if (normTitle && normTitle.length >= 4) {
    const tokenSubset = (small: string, big: string): boolean => {
      const sa = new Set(small.split(' ').filter(Boolean));
      const sb = new Set(big.split(' ').filter(Boolean));
      const [smallSet, bigSet] = sa.size <= sb.size ? [sa, sb] : [sb, sa];
      if (smallSet.size === 0) return false;
      let hits = 0;
      smallSet.forEach((t) => { if (bigSet.has(t)) hits++; });
      return hits === smallSet.size;
    };

    const fuzzyCandidates = headers.filter((h) => {
      const hNorm = normalizeTitle(h.title);
      if (!hNorm || hNorm === normTitle) return false;
      return tokenSubset(normTitle, hNorm) || tokenSubset(hNorm, normTitle);
    });

    if (fuzzyCandidates.length === 1) {
      const match = fuzzyCandidates[0];
      return {
        header: match,
        resolvedId: match.id,
        resolvedTitle: match.title,
        breadcrumb: match.breadcrumb || '',
        isOrphan: false,
        matchType: 'fuzzy-title',
      };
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
      const newGroup: GroupedSectionNotes = {
        sectionId: resolved.resolvedId,
        originalSectionId: note.sectionId,
        displayTitle: resolved.resolvedTitle,
        parentTitle: resolved.header?.parentTitle || note.parentTitle || undefined,
        breadcrumb: resolved.breadcrumb,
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

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { auth, db } from '../lib/firebase';
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  collection,
  onSnapshot,
  query,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { useAppStore, broadcastSyncMessage } from './useAppStore';
import {
  getCachedGuide,
  setCachedGuide,
  deleteCachedGuide,
  migrateCachedGuide,
} from '../lib/guideCache';
import {
  type TripInfo,
  extractTripInfo,
  getCachedTripInfo,
  cacheTripInfo,
  invalidateTripInfo,
  migrateTripInfoCache,
  setCachedOfflineReady,
} from '../lib/tripInfo';
import { type AuthorDoc, authorsCacheByTrip } from '../lib/authorsCache';

export interface TripMeta {
  title?: string;
  subtitle?: string;
  accentColor?: string;
  accentColorDark?: string;
  createdAt?: number;
  author?: string;
  authorId?: string | null;
  ownerUid?: string | null;
  ownerUids?: string[];
  isLocked?: boolean;
  hasPin?: boolean;
  pinHash?: string | null;
  guideNumChunks?: number;
  guideUpdatedAt?: number;
}

export function getLocalGuideVersionSync(tripCode: string | null | undefined): number {
  if (!tripCode || typeof window === 'undefined') return 0;
  try {
    const val = Number(localStorage.getItem(`nomadic_guide_ts_${tripCode}`) || 0);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function setLocalGuideVersionSync(tripCode: string | null | undefined, ts: number): void {
  if (!tripCode || typeof window === 'undefined' || !ts) return;
  try {
    localStorage.setItem(`nomadic_guide_ts_${tripCode}`, String(ts));
  } catch {
    // ignore storage errors
  }
}

/**
 * Единая проверка владения поездкой с учётом привязанных гостевых устройств (`linkedUids`)
 * и списка `ownerUids` в метаданных поездки.
 */
export function isTripOwnerByMeta(
  meta: TripMeta | null | undefined,
  currentUid: string | null | undefined,
  linkedUids: string[] = [],
  userName?: string | null
): boolean {
  if (!meta) return false;
  if (!meta.ownerUid && !meta.authorId && (!meta.ownerUids || meta.ownerUids.length === 0)) {
    return true;
  }
  const allMyUids = new Set(
    [currentUid, ...linkedUids].filter((id): id is string => typeof id === 'string' && id.length > 0)
  );
  if (allMyUids.size > 0) {
    if (meta.ownerUid && allMyUids.has(meta.ownerUid)) return true;
    if (meta.authorId && allMyUids.has(meta.authorId)) return true;
    if (Array.isArray(meta.ownerUids) && meta.ownerUids.some((id) => allMyUids.has(id))) {
      return true;
    }
  }
  if (meta.author && userName && meta.author.trim().toLowerCase() === userName.trim().toLowerCase()) {
    return true;
  }
  return false;
}

export interface LibraryTrip {
  tripCode: string;
  meta: TripMeta;
  addedAt: number;
}

interface LibraryState {
  libraryTrips: LibraryTrip[];
  isLibraryLoading: boolean;
  /** Принудительный перезапуск подписки на библиотеку (кнопка «Повторить» при медленной сети) */
  restartLibrarySubscription: () => void;
  uploadGuideContent: (tripCode: string, markdownText: string) => Promise<void>;
  updateGuideContent: (tripCode: string, markdownText: string) => Promise<void>;
  fetchGuideContent: (tripCode: string) => Promise<string | null>;
  prefetchGuideContent: (tripCode: string) => Promise<string | null>;
  fetchTripMeta: (tripCode: string) => Promise<TripMeta | null>;
  addTripToLibrary: (libraryCode: string, tripCode: string, meta: TripMeta) => Promise<void>;
  updateTripMeta: (tripCode: string, updates: Partial<TripMeta>) => Promise<void>;
  applyRemoteTripMetaUpdate: (tripCode: string, remoteMeta: TripMeta) => void;
  removeTripFromLibrary: (libraryCode: string, tripCode: string) => Promise<void>;
  rotateTripCode: (
    libraryCode: string,
    oldCode: string,
    newCode: string,
    newMeta: TripMeta,
    fallbackAuthors?: AuthorDoc[]
  ) => Promise<TripInfo | null>;
  subscribeToLibrary: (libraryCode: string) => () => void;
}

let currentSubscribedLibraryCode: string | null = null;
let unsubLibrary: (() => void) | null = null;
let unsubLibraryMetaDoc: (() => void) | null = null;
const inFlightGuideFetches = new Map<string, Promise<string | null>>();
// Получали ли мы уже непустой снапшот с сервера в текущей подписке.
// Защита от «мигания» пустого состояния: пока сервер не прислал реальные данные,
// пустой снапшот (лаг сети/прав) не затирает локальный персист-список.
let hasServerSnapshot = false;

// Набор кодов поездок, явно удалённых пользователем в текущей сессии,
// чтобы фоновый self-healing в App.tsx не воскрешал удалённую поездку обратно в библиотеку.
const deletedTripCodes = new Set<string>();
// Оптимистичные патчи метаданных поездок на время записи в Firestore,
// чтобы промежуточный onSnapshot со старыми данными не откатывал переключатели в UI.
const pendingMetaPatches = new Map<string, Partial<TripMeta>>();

export function isDeletedTripCode(tripCode: string | null | undefined): boolean {
  if (!tripCode) return false;
  return deletedTripCodes.has(tripCode);
}

const BATCH_LIMIT = 400;

type BatchOp =
  | { type: 'set'; ref: DocumentReference; data: Record<string, unknown>; merge?: boolean }
  | { type: 'delete'; ref: DocumentReference };

async function executeBatchOps(ops: BatchOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const slice = ops.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const op of slice) {
      if (op.type === 'set') {
        if (op.merge) {
          batch.set(op.ref, op.data, { merge: true });
        } else {
          batch.set(op.ref, op.data);
        }
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }
}

function withFirestoreTimeout<T>(promise: Promise<T>, ms = 7000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Firestore operation timed out')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    );
  });
}

/**
 * Полностью очищает локальные кэши (IndexedDB, localStorage, sessionStorage, ОЗУ) для кода поездки.
 */
function cleanLocalTripCaches(tripCode: string): void {
  invalidateTripInfo(tripCode);
  authorsCacheByTrip.delete(tripCode);
  void deleteCachedGuide(tripCode);
  try {
    localStorage.removeItem(`reading_pos_${tripCode}`);
    localStorage.removeItem(`nomadic_guide_ts_${tripCode}`);
    localStorage.removeItem(`nomadic_trip_accents_${tripCode}`);
    localStorage.removeItem(`nomadic_unlocked_${tripCode.toUpperCase()}`);
  } catch {
    // ignore storage errors
  }
  try {
    sessionStorage.removeItem(`nomadic_unlocked_${tripCode}`);
  } catch {
    // ignore storage errors
  }
}

/**
 * Полностью удаляет документ поездки `trips/{tripCode}` и все вложенные подколлекции из Firestore.
 * Сначала удаляются дочерние подколлекции (пока `meta/info` существует для проверки `isTripOwner` в rules),
 * а в финальном батче — `meta` и корневой документ `trips/{tripCode}`.
 */
async function purgeTripFromFirestore(tripCode: string): Promise<void> {
  try {
    const [guideSnap, authorsSnap, notesSnap, bookmarksSnap, filesSnap, metaSnap] =
      await withFirestoreTimeout(
        Promise.all([
          getDocs(collection(db, 'trips', tripCode, 'guideContent')),
          getDocs(collection(db, 'trips', tripCode, 'authors')),
          getDocs(collection(db, 'trips', tripCode, 'notes')),
          getDocs(collection(db, 'trips', tripCode, 'bookmarks')),
          getDocs(collection(db, 'trips', tripCode, 'files')),
          getDocs(collection(db, 'trips', tripCode, 'meta')),
        ]),
        8000
      );

    const subOps: BatchOp[] = [];

    for (const fDoc of filesSnap.docs) {
      const fileChunksSnap = await withFirestoreTimeout(
        getDocs(collection(db, 'trips', tripCode, 'files', fDoc.id, 'chunks')),
        5000
      );
      fileChunksSnap.forEach((cDoc) => subOps.push({ type: 'delete', ref: cDoc.ref }));
      subOps.push({ type: 'delete', ref: fDoc.ref });
    }

    guideSnap.forEach((d) => subOps.push({ type: 'delete', ref: d.ref }));
    authorsSnap.forEach((d) => subOps.push({ type: 'delete', ref: d.ref }));
    notesSnap.forEach((d) => subOps.push({ type: 'delete', ref: d.ref }));
    bookmarksSnap.forEach((d) => subOps.push({ type: 'delete', ref: d.ref }));

    if (subOps.length > 0) {
      await withFirestoreTimeout(executeBatchOps(subOps), 8000);
    }

    const finalOps: BatchOp[] = [];
    metaSnap.forEach((d) => finalOps.push({ type: 'delete', ref: d.ref }));
    finalOps.push({ type: 'delete', ref: doc(db, 'trips', tripCode) });
    await withFirestoreTimeout(executeBatchOps(finalOps), 8000);
  } catch (e) {
    console.warn(`Failed to purge trip ${tripCode} from Firestore:`, e);
  }
}

/**
 * Приводит документ снапшота к LibraryTrip с защитой от битых данных.
 * Один документ без meta больше не роняет всю библиотеку в ErrorBoundary.
 */
function toSafeTrip(docData: unknown, fallbackId: string): LibraryTrip | null {
  if (!docData || typeof docData !== 'object') return null;
  const data = docData as Record<string, unknown>;
  const rawMeta = data.meta;
  const meta: TripMeta = (rawMeta && typeof rawMeta === 'object')
    ? (rawMeta as TripMeta)
    : {};
  return {
    tripCode: typeof data.tripCode === 'string' && data.tripCode ? data.tripCode : fallbackId,
    meta,
    addedAt: typeof data.addedAt === 'number' ? data.addedAt : 0,
  };
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      libraryTrips: [],
      isLibraryLoading: true,

    updateGuideContent: async (tripCode: string, markdownText: string) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!currentUid) throw new Error("No user UID");

      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      const infoDoc = await getDoc(infoRef);
      const oldNumChunks = infoDoc.exists() ? (infoDoc.data().guideNumChunks || 0) : 0;

      // Limit chunk size to 350,000 characters to stay safely below Firestore 1MB byte limit for UTF-8 Cyrillic
      const chunkSize = 350000;
      const newNumChunks = Math.ceil(markdownText.length / chunkSize);
      const now = Date.now();
      const ops: BatchOp[] = [];

      for (let c = 0; c < newNumChunks; c++) {
        const chunkRef = doc(db, 'trips', tripCode, 'guideContent', c.toString());
        ops.push({
          type: 'set',
          ref: chunkRef,
          data: {
            data: markdownText.substring(c * chunkSize, (c + 1) * chunkSize),
            authorId: currentUid,
            updatedAt: now,
          },
        });
      }

      if (oldNumChunks > newNumChunks) {
        for (let c = newNumChunks; c < oldNumChunks; c++) {
          const chunkRef = doc(db, 'trips', tripCode, 'guideContent', c.toString());
          ops.push({ type: 'delete', ref: chunkRef });
        }
      }

      ops.push({
        type: 'set',
        ref: infoRef,
        data: { guideNumChunks: newNumChunks, guideUpdatedAt: now },
        merge: true,
      });

      if (state.libraryCode) {
        ops.push({
          type: 'set',
          ref: doc(db, 'libraries', state.libraryCode, 'trips', tripCode),
          data: { meta: { guideNumChunks: newNumChunks, guideUpdatedAt: now } },
          merge: true,
        });
      }

      await executeBatchOps(ops);
      setLocalGuideVersionSync(tripCode, now);
      broadcastSyncMessage({ type: 'guide-updated', tripCode, updatedAt: now });
    },

    uploadGuideContent: async (tripCode: string, markdownText: string) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!currentUid) throw new Error("No user UID");

      // Limit chunk size to 350,000 characters to stay safely below Firestore 1MB byte limit for UTF-8 Cyrillic
      const chunkSize = 350000;
      const numChunks = Math.ceil(markdownText.length / chunkSize);
      const now = Date.now();
      const ops: BatchOp[] = [];

      for (let c = 0; c < numChunks; c++) {
        const chunkRef = doc(db, 'trips', tripCode, 'guideContent', c.toString());
        ops.push({
          type: 'set',
          ref: chunkRef,
          data: {
            data: markdownText.substring(c * chunkSize, (c + 1) * chunkSize),
            authorId: currentUid,
            updatedAt: now,
          },
        });
      }

      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      ops.push({
        type: 'set',
        ref: infoRef,
        data: { guideNumChunks: numChunks, guideUpdatedAt: now },
        merge: true,
      });

      await executeBatchOps(ops);
      setLocalGuideVersionSync(tripCode, now);
      broadcastSyncMessage({ type: 'guide-updated', tripCode, updatedAt: now });
    },

    fetchTripMeta: async (tripCode: string): Promise<TripMeta | null> => {
      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      const infoDoc = await getDoc(infoRef);
      if (infoDoc.exists()) {
        return infoDoc.data() as TripMeta;
      }
      return null;
    },

    prefetchGuideContent: async (tripCode: string): Promise<string | null> => {
      if (!tripCode) return null;
      // Fast check: already cached locally (also warms memoryGuideCache)
      const existing = await getCachedGuide(tripCode);
      if (existing) {
        setCachedOfflineReady(tripCode, true);
        if (!getCachedTripInfo(tripCode)) {
          cacheTripInfo(tripCode, extractTripInfo(existing));
        }
        return existing;
      }
      // Background fetch and cache
      const md = await useLibraryStore.getState().fetchGuideContent(tripCode);
      if (md) {
        setCachedOfflineReady(tripCode, true);
        if (!getCachedTripInfo(tripCode)) {
          cacheTripInfo(tripCode, extractTripInfo(md));
        }
      }
      return md;
    },

    fetchGuideContent: async (tripCode: string): Promise<string | null> => {
      if (!tripCode) return null;

      // 1. Deduplicate in-flight promises
      if (inFlightGuideFetches.has(tripCode)) {
        return inFlightGuideFetches.get(tripCode)!;
      }

      const fetchPromise = (async () => {
        try {
          // Fast single-roundtrip batch query for all chunks in guideContent
          const chunksCol = collection(db, 'trips', tripCode, 'guideContent');
          const chunksSnap = await getDocs(chunksCol);
          
          if (!chunksSnap.empty) {
            const sortedDocs = chunksSnap.docs.sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));
            const fullMarkdown = sortedDocs.map(d => d.data().data || '').join('');
            if (fullMarkdown) {
              await setCachedGuide(tripCode, fullMarkdown);
              return fullMarkdown;
            }
          }

          // Fallback: lookup via meta/info guideNumChunks if collection was empty or index not ready
          const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
          const infoDoc = await getDoc(infoRef);
          if (!infoDoc.exists()) return null;

          const numChunks = infoDoc.data().guideNumChunks;
          if (typeof numChunks !== 'number') return null;

          const chunkPromises = Array.from({ length: numChunks }, (_, i) => 
            getDoc(doc(db, 'trips', tripCode, 'guideContent', i.toString()))
          );
          const chunkDocs = await Promise.all(chunkPromises);
          const fullMarkdown = chunkDocs
            .map(d => d.exists() ? d.data().data : '')
            .join('');

          if (fullMarkdown) {
            await setCachedGuide(tripCode, fullMarkdown);
          }
          return fullMarkdown;
        } finally {
          inFlightGuideFetches.delete(tripCode);
        }
      })();

      inFlightGuideFetches.set(tripCode, fetchPromise);
      return fetchPromise;
    },

    addTripToLibrary: async (libraryCode: string, tripCode: string, meta: TripMeta) => {
      deletedTripCodes.delete(tripCode);
      const now = Date.now();
      const libraryTripRef = doc(db, 'libraries', libraryCode, 'trips', tripCode);

      set((s) => {
        const exists = s.libraryTrips.some((t) => t.tripCode === tripCode);
        const nextTrip: LibraryTrip = { tripCode, meta, addedAt: now };
        return {
          libraryTrips: exists
            ? s.libraryTrips.map((t) => (t.tripCode === tripCode ? nextTrip : t))
            : [nextTrip, ...s.libraryTrips],
        };
      });

      const safeMeta = { ...meta };
      if (safeMeta.title === 'Nomadic') {
        delete (safeMeta as any).title;
      }

      await setDoc(libraryTripRef, {
        tripCode,
        meta: safeMeta,
        addedAt: now
      }, { merge: true });
      
      // Also update the trip's own meta/info with these fields
      if (Object.keys(safeMeta).length > 0) {
        const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
        await setDoc(infoRef, safeMeta, { merge: true });
      }
    },

    updateTripMeta: async (tripCode: string, updates: Partial<TripMeta>) => {
      const state = useAppStore.getState();
      const libraryCode = state.libraryCode;

      // Сохраняем предыдущее состояние для отката при ошибке сети
      const prevTrip = get().libraryTrips.find((t) => t.tripCode === tripCode);
      const prevMetaSnapshot = prevTrip ? { ...prevTrip.meta } : null;

      // 1. Мгновенное оптимистичное обновление в ОЗУ и localStorage (0 мс задержки в UI)
      const existingPatch = pendingMetaPatches.get(tripCode) || {};
      const nextPatch: Partial<TripMeta> = { ...existingPatch, ...updates };
      pendingMetaPatches.set(tripCode, nextPatch);

      set((s) => ({
        libraryTrips: s.libraryTrips.map((t) =>
          t.tripCode === tripCode
            ? { ...t, meta: { ...t.meta, ...updates } }
            : t
        ),
      }));

      try {
        // 2. Атомарная запись в оба документа за 1 сетевой раундтрип без лишнего getDoc
        const batch = writeBatch(db);
        const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
        batch.set(infoRef, updates, { merge: true });

        if (libraryCode) {
          const libraryTripRef = doc(db, 'libraries', libraryCode, 'trips', tripCode);
          batch.set(
            libraryTripRef,
            {
              tripCode,
              meta: updates,
            },
            { merge: true }
          );
        }

        await withFirestoreTimeout(batch.commit(), 7000);
      } catch (err) {
        // Откатываем оптимистичное состояние при ошибке записи
        pendingMetaPatches.delete(tripCode);
        if (prevMetaSnapshot) {
          set((s) => ({
            libraryTrips: s.libraryTrips.map((t) =>
              t.tripCode === tripCode ? { ...t, meta: prevMetaSnapshot } : t
            ),
          }));
        }
        throw err;
      } finally {
        const currentPatch = pendingMetaPatches.get(tripCode);
        if (currentPatch === nextPatch) {
          pendingMetaPatches.delete(tripCode);
        }
      }
    },

    applyRemoteTripMetaUpdate: (tripCode: string, remoteMeta: TripMeta) => {
      set((s) => {
        const target = s.libraryTrips.find((t) => t.tripCode === tripCode);
        if (!target) return s;
        const pendingPatch = pendingMetaPatches.get(tripCode);
        const mergedMeta: TripMeta = pendingPatch
          ? { ...target.meta, ...remoteMeta, ...pendingPatch }
          : { ...target.meta, ...remoteMeta };
        const keys = Object.keys(mergedMeta) as Array<keyof TripMeta>;
        const hasDiff = keys.some((k) => JSON.stringify(target.meta[k]) !== JSON.stringify(mergedMeta[k]));
        if (!hasDiff) return s;
        return {
          libraryTrips: s.libraryTrips.map((t) =>
            t.tripCode === tripCode ? { ...t, meta: mergedMeta } : t
          ),
        };
      });
    },

    rotateTripCode: async (
      libraryCode: string,
      oldCode: string,
      newCode: string,
      newMeta: TripMeta,
      fallbackAuthors: AuthorDoc[] = []
    ): Promise<TripInfo | null> => {
      deletedTripCodes.add(oldCode);
      deletedTripCodes.delete(newCode);
      hasServerSnapshot = true;

      // 1. Читаем все данные старой поездки параллельно
      const [infoSnap, authorsSnap, guideSnap, notesSnap, bookmarksSnap, filesSnap] = await Promise.all([
        getDoc(doc(db, 'trips', oldCode, 'meta', 'info')),
        getDocs(collection(db, 'trips', oldCode, 'authors')),
        getDocs(collection(db, 'trips', oldCode, 'guideContent')),
        getDocs(collection(db, 'trips', oldCode, 'notes')),
        getDocs(collection(db, 'trips', oldCode, 'bookmarks')),
        getDocs(collection(db, 'trips', oldCode, 'files')),
      ]);

      const mergedMeta: TripMeta = {
        ...(infoSnap.exists() ? (infoSnap.data() as TripMeta) : {}),
        ...newMeta,
      };

      // 2. Мгновенная миграция локальных кэшей (IndexedDB + TripInfo + прогресс чтения + авторы)
      let markdown = await migrateCachedGuide(oldCode, newCode);
      if (!markdown && !guideSnap.empty) {
        const sortedDocs = [...guideSnap.docs].sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));
        markdown = sortedDocs.map((d) => d.data().data || '').join('');
        if (markdown) {
          await setCachedGuide(newCode, markdown);
        }
      }

      let migratedInfo = migrateTripInfoCache(oldCode, newCode);
      if (!migratedInfo && markdown) {
        migratedInfo = extractTripInfo(markdown);
        cacheTripInfo(newCode, migratedInfo);
      }
      if (markdown) {
        setCachedOfflineReady(newCode, true);
      }

      const cachedAuthors = authorsCacheByTrip.get(oldCode) || fallbackAuthors;
      if (cachedAuthors.length > 0) {
        authorsCacheByTrip.set(newCode, cachedAuthors);
      }
      authorsCacheByTrip.delete(oldCode);

      try {
        const oldProgress = localStorage.getItem(`reading_pos_${oldCode}`);
        if (oldProgress !== null) {
          localStorage.setItem(`reading_pos_${newCode}`, oldProgress);
          localStorage.removeItem(`reading_pos_${oldCode}`);
        }
        const oldLocalUnlocked = localStorage.getItem(`nomadic_unlocked_${oldCode.toUpperCase()}`);
        if (oldLocalUnlocked !== null) {
          localStorage.setItem(`nomadic_unlocked_${newCode.toUpperCase()}`, oldLocalUnlocked);
          localStorage.removeItem(`nomadic_unlocked_${oldCode.toUpperCase()}`);
        }
      } catch {
        // ignore storage errors
      }

      try {
        const oldUnlocked = sessionStorage.getItem(`nomadic_unlocked_${oldCode}`);
        if (oldUnlocked !== null) {
          sessionStorage.setItem(`nomadic_unlocked_${newCode}`, oldUnlocked);
          sessionStorage.removeItem(`nomadic_unlocked_${oldCode}`);
        }
      } catch {
        // ignore storage errors
      }

      // 3. Обновляем карточку в сторе на месте (сохраняя addedAt), чтобы она не прыгала
      const existingTrip = get().libraryTrips.find((t) => t.tripCode === oldCode);
      const preservedAddedAt = existingTrip?.addedAt ?? Date.now();

      set((s) => ({
        libraryTrips: s.libraryTrips.map((t) =>
          t.tripCode === oldCode
            ? { tripCode: newCode, meta: mergedMeta, addedAt: preservedAddedAt }
            : t
        ),
      }));

      // Меняем активный tripCode ТОЛЬКО если эта поездка действительно была открыта
      const appState = useAppStore.getState();
      if (appState.tripCode === oldCode) {
        appState.setTripCode(newCode);
      }

      // 4. Готовим батч-запись всех подколлекций в новый код + обновление библиотеки пользователя
      const copyOps: BatchOp[] = [
        {
          type: 'set',
          ref: doc(db, 'trips', newCode, 'meta', 'info'),
          data: mergedMeta as Record<string, unknown>,
        },
        {
          type: 'set',
          ref: doc(db, 'libraries', libraryCode, 'trips', newCode),
          data: {
            tripCode: newCode,
            meta: mergedMeta,
            addedAt: preservedAddedAt,
          },
        },
        {
          type: 'delete',
          ref: doc(db, 'libraries', libraryCode, 'trips', oldCode),
        },
      ];

      if (!authorsSnap.empty) {
        authorsSnap.forEach((aDoc) => {
          copyOps.push({
            type: 'set',
            ref: doc(db, 'trips', newCode, 'authors', aDoc.id),
            data: aDoc.data(),
          });
        });
      } else {
        for (const a of fallbackAuthors) {
          copyOps.push({
            type: 'set',
            ref: doc(db, 'trips', newCode, 'authors', a.key),
            data: {
              name: a.name,
              ...(a.color ? { color: a.color } : {}),
              uids: a.uids || [],
              ...(a.photoUrl ? { photoUrl: a.photoUrl } : {}),
              ...(a.avatarPreset ? { avatarPreset: a.avatarPreset } : {}),
            },
          });
        }
      }

      guideSnap.forEach((gDoc) => {
        copyOps.push({
          type: 'set',
          ref: doc(db, 'trips', newCode, 'guideContent', gDoc.id),
          data: gDoc.data(),
        });
      });

      notesSnap.forEach((nDoc) => {
        copyOps.push({
          type: 'set',
          ref: doc(db, 'trips', newCode, 'notes', nDoc.id),
          data: nDoc.data(),
        });
      });

      bookmarksSnap.forEach((bDoc) => {
        copyOps.push({
          type: 'set',
          ref: doc(db, 'trips', newCode, 'bookmarks', bDoc.id),
          data: bDoc.data(),
        });
      });

      for (const fDoc of filesSnap.docs) {
        copyOps.push({
          type: 'set',
          ref: doc(db, 'trips', newCode, 'files', fDoc.id),
          data: fDoc.data(),
        });
        const fileChunksSnap = await getDocs(collection(db, 'trips', oldCode, 'files', fDoc.id, 'chunks'));
        fileChunksSnap.forEach((cDoc) => {
          copyOps.push({
            type: 'set',
            ref: doc(db, 'trips', newCode, 'files', fDoc.id, 'chunks', cDoc.id),
            data: cDoc.data(),
          });
        });
      }

      await executeBatchOps(copyOps);

      // 5. Полностью очищаем старую поездку из Firestore и локального кэша
      await purgeTripFromFirestore(oldCode);
      cleanLocalTripCaches(oldCode);

      return migratedInfo;
    },

    removeTripFromLibrary: (libraryCode: string, tripCode: string): Promise<void> => {
      deletedTripCodes.add(tripCode);
      hasServerSnapshot = true;

      const targetTrip = get().libraryTrips.find((t) => t.tripCode === tripCode);
      const remaining = get().libraryTrips.filter((t) => t.tripCode !== tripCode);
      const appState = useAppStore.getState();
      const wasActiveTrip = appState.tripCode === tripCode;
      const nextTripCode = remaining[0]?.tripCode ?? null;

      // Мгновенное оптимистичное удаление локально и очистка кэшей
      set({
        libraryTrips: remaining,
      });
      cleanLocalTripCaches(tripCode);

      if (wasActiveTrip) {
        // Переключаем активный путеводитель в следующем микротике, чтобы ConfirmDialog
        // в LibraryScreen успел синхронно закрыться и снять scroll-lock до смены корневого дерева App
        setTimeout(() => {
          if (useAppStore.getState().tripCode === tripCode) {
            useAppStore.getState().setTripCode(nextTripCode);
          }
        }, 0);
      }

      // Фоновое удаление из Firestore и умная сборка мусора (не блокирует UI и закрытие модального окна)
      void (async () => {
        try {
          const libraryTripRef = doc(db, 'libraries', libraryCode, 'trips', tripCode);
          await withFirestoreTimeout(deleteDoc(libraryTripRef), 7000);
        } catch (e) {
          console.warn('Library trip doc deletion error:', e);
        }

        // Умная сборка мусора в Firestore:
        // Если поездка создана текущим пользователем и в ней нет других участников (или пользователь был последним участником),
        // полностью удаляем документ поездки и все её подколлекции из БД.
        try {
          const currentAppState = useAppStore.getState();
          const currentUid = auth.currentUser?.uid || currentAppState.userUid;
          const currentName = (currentAppState.userName || '').trim().toLowerCase();

          const [infoSnap, authorsSnap] = await withFirestoreTimeout(
            Promise.all([
              getDoc(doc(db, 'trips', tripCode, 'meta', 'info')),
              getDocs(collection(db, 'trips', tripCode, 'authors')),
            ]),
            7000
          );

          const meta = (infoSnap.exists() ? infoSnap.data() : targetTrip?.meta) as TripMeta | undefined;
          const isOwner = isTripOwnerByMeta(meta, currentUid, currentAppState.linkedUids, currentAppState.userName);

          const myUids = new Set([currentUid, ...(currentAppState.linkedUids || [])].filter(Boolean));
          const isDocCurrentUser = (docId: string, data: Record<string, unknown>): boolean => {
            const uids = Array.isArray(data.uids) ? (data.uids as string[]) : [];
            if (uids.some((id) => myUids.has(id))) return true;
            const name = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
            if (currentName && (name === currentName || docId.trim().toLowerCase() === currentName)) return true;
            return false;
          };

          const otherAuthors = authorsSnap.docs.filter((d) => !isDocCurrentUser(d.id, d.data() as Record<string, unknown>));

          if (isOwner && otherAuthors.length === 0) {
            await purgeTripFromFirestore(tripCode);
          } else if (!isOwner) {
            // Если выходит участник — убираем его карточку из списка участников поездки
            const ownAuthorDocs = authorsSnap.docs.filter((d) => isDocCurrentUser(d.id, d.data() as Record<string, unknown>));
            for (const d of ownAuthorDocs) {
              await withFirestoreTimeout(deleteDoc(d.ref), 5000);
            }
          }
        } catch (e) {
          console.warn('Smart trip cleanup skipped:', e);
        }
      })();

      return Promise.resolve();
    },

    restartLibrarySubscription: () => {
      const code = currentSubscribedLibraryCode;
      if (!code) return;
      if (unsubLibrary) {
        unsubLibrary();
        unsubLibrary = null;
      }
      if (unsubLibraryMetaDoc) {
        unsubLibraryMetaDoc();
        unsubLibraryMetaDoc = null;
      }
      currentSubscribedLibraryCode = null;
      useLibraryStore.getState().subscribeToLibrary(code);
    },

    subscribeToLibrary: (libraryCode: string) => {
      if (currentSubscribedLibraryCode === libraryCode && unsubLibrary) {
        return () => {};
      }

      if (unsubLibrary) {
        unsubLibrary();
        unsubLibrary = null;
      }
      if (unsubLibraryMetaDoc) {
        unsubLibraryMetaDoc();
        unsubLibraryMetaDoc = null;
      }
      currentSubscribedLibraryCode = libraryCode;
      hasServerSnapshot = false;

      // Live-синхронизация связанных UID и настроек гостевой/облачной библиотеки между устройствами
      unsubLibraryMetaDoc = onSnapshot(
        doc(db, 'libraries', libraryCode),
        (libSnap) => {
          if (!libSnap.exists() || libSnap.metadata.hasPendingWrites) return;
          const data = libSnap.data();
          const appState = useAppStore.getState();
          const currentUid = auth.currentUser?.uid || appState.userUid;
          const docUids = Array.isArray(data.linkedUids) ? (data.linkedUids as string[]) : [];
          const ownerUid = typeof data.ownerUid === 'string' ? data.ownerUid : null;
          const merged = Array.from(
            new Set(
              [
                ...(appState.linkedUids || []),
                ...docUids,
                ...(ownerUid ? [ownerUid] : []),
                ...(currentUid ? [currentUid] : []),
              ].filter((id): id is string => typeof id === 'string' && id.length > 0)
            )
          );

          const remoteTripCode =
            typeof data.lastActiveTripCode === 'string' &&
            data.lastActiveTripCode.trim() &&
            !deletedTripCodes.has(data.lastActiveTripCode.trim())
              ? data.lastActiveTripCode.trim()
              : undefined;
          const remoteTripTs =
            typeof data.lastActiveTripUpdatedAt === 'number'
              ? data.lastActiveTripUpdatedAt
              : typeof data.updatedAt === 'number'
                ? data.updatedAt
                : undefined;

          appState.applyRemoteAppSettings({
            linkedUids: merged,
            ...(data.theme === 'light' || data.theme === 'dark' ? { theme: data.theme } : {}),
            ...(typeof data.readingFontSize === 'string' ? { readingFontSize: data.readingFontSize } : {}),
            ...(remoteTripCode
              ? { lastActiveTripCode: remoteTripCode, lastActiveTripUpdatedAt: remoteTripTs }
              : {}),
            ...(appState.isAnonymous
              ? {
                  ...(typeof data.ownerName === 'string' && data.ownerName.trim() ? { userName: data.ownerName.trim() } : {}),
                  ...(typeof data.userColor === 'string' && data.userColor ? { userColor: data.userColor } : {}),
                  ...(typeof data.avatarPreset === 'string' && data.avatarPreset ? { userAvatarPreset: data.avatarPreset } : {}),
                }
              : {}),
          });
        },
        () => {
          // ignore doc listener errors
        }
      );

      const q = query(collection(db, 'libraries', libraryCode, 'trips'));
      unsubLibrary = onSnapshot(q, (snapshot) => {
        const trips: LibraryTrip[] = [];
        snapshot.forEach((doc) => {
          const safe = toSafeTrip(doc.data(), doc.id);
          if (safe && !deletedTripCodes.has(safe.tripCode)) {
            const pendingPatch = pendingMetaPatches.get(safe.tripCode);
            trips.push(
              pendingPatch ? { ...safe, meta: { ...safe.meta, ...pendingPatch } } : safe
            );
          }
        });
        // Sort by addedAt descending
        trips.sort((a, b) => b.addedAt - a.addedAt);

        // Первый пустой снапшот не должен миганием затирать локальный список:
        // держим персист-данные, пока сервер не подтвердит реальное состояние.
        if (trips.length === 0 && !hasServerSnapshot && deletedTripCodes.size === 0) {
          set({ isLibraryLoading: false });
          return;
        }
        hasServerSnapshot = true;
        set({ libraryTrips: trips, isLibraryLoading: false });
      }, (error) => {
        console.warn("Error subscribing to library:", error);
        set({ isLibraryLoading: false });
      });

      return () => {
        // Keep active subscription alive in the background
      };
    }
  }),
  {
    name: 'nomadic_library_trips',
    partialize: (state) => ({ libraryTrips: state.libraryTrips })
  }
));

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { auth, db } from '../lib/firebase';
import { doc, setDoc, getDoc, getDocs, deleteDoc, collection, onSnapshot, query } from 'firebase/firestore';
import { useAppStore } from './useAppStore';
import { getCachedGuide, setCachedGuide } from '../lib/guideCache';

export interface TripMeta {
  title?: string;
  subtitle?: string;
  accentColor?: string;
  accentColorDark?: string;
  createdAt?: number;
  author?: string;
  authorId?: string | null;
  ownerUid?: string | null;
  isLocked?: boolean;
  hasPin?: boolean;
  pinHash?: string | null;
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
  removeTripFromLibrary: (libraryCode: string, tripCode: string) => Promise<void>;
  subscribeToLibrary: (libraryCode: string) => () => void;
}

let currentSubscribedLibraryCode: string | null = null;
let unsubLibrary: (() => void) | null = null;
const inFlightGuideFetches = new Map<string, Promise<string | null>>();
// Получали ли мы уже непустой снапшот с сервера в текущей подписке.
// Защита от «мигания» пустого состояния: пока сервер не прислал реальные данные,
// пустой снапшот (лаг сети/прав) не затирает локальный персист-список.
let hasServerSnapshot = false;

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
    (set) => ({
      libraryTrips: [],
      isLibraryLoading: true,

    updateGuideContent: async (tripCode: string, markdownText: string) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!currentUid) throw new Error("No user UID");

      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      const infoDoc = await getDoc(infoRef);
      if (!infoDoc.exists()) throw new Error("Meta info not found");
      
      const oldNumChunks = infoDoc.data().guideNumChunks || 0;

      // Limit chunk size to 350,000 characters to stay safely below Firestore 1MB byte limit for UTF-8 Cyrillic
      const chunkSize = 350000;
      const newNumChunks = Math.ceil(markdownText.length / chunkSize);
      
      for (let c = 0; c < newNumChunks; c++) {
        const chunkRef = doc(db, 'trips', tripCode, 'guideContent', c.toString());
        await setDoc(chunkRef, { 
          data: markdownText.substring(c * chunkSize, (c + 1) * chunkSize),
          authorId: currentUid,
          updatedAt: Date.now()
        });
      }

      // Delete extra chunks
      if (oldNumChunks > newNumChunks) {
        for (let c = newNumChunks; c < oldNumChunks; c++) {
          const chunkRef = doc(db, 'trips', tripCode, 'guideContent', c.toString());
          await deleteDoc(chunkRef);
        }
      }

      await setDoc(infoRef, { guideNumChunks: newNumChunks }, { merge: true });
    },

    uploadGuideContent: async (tripCode: string, markdownText: string) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!currentUid) throw new Error("No user UID");

      // Limit chunk size to 350,000 characters to stay safely below Firestore 1MB byte limit for UTF-8 Cyrillic
      const chunkSize = 350000;
      const numChunks = Math.ceil(markdownText.length / chunkSize);
      
      for (let c = 0; c < numChunks; c++) {
        const chunkRef = doc(db, 'trips', tripCode, 'guideContent', c.toString());
        await setDoc(chunkRef, { 
          data: markdownText.substring(c * chunkSize, (c + 1) * chunkSize),
          authorId: currentUid,
          updatedAt: Date.now()
        });
      }

      // Store numChunks in meta/info to know how many chunks to fetch
      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      await setDoc(infoRef, { guideNumChunks: numChunks }, { merge: true });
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
      // Fast check: already cached locally
      const existing = await getCachedGuide(tripCode);
      if (existing) return existing;
      // Background fetch and cache
      return useLibraryStore.getState().fetchGuideContent(tripCode);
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
      const libraryTripRef = doc(db, 'libraries', libraryCode, 'trips', tripCode);
      await setDoc(libraryTripRef, {
        tripCode,
        meta,
        addedAt: Date.now()
      });
      
      // Also update the trip's own meta/info with these fields
      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      await setDoc(infoRef, meta, { merge: true });
    },

    updateTripMeta: async (tripCode: string, updates: Partial<TripMeta>) => {
      const state = useAppStore.getState();
      const libraryCode = state.libraryCode;
      
      const infoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      await setDoc(infoRef, updates, { merge: true });

      if (libraryCode) {
        const libraryTripRef = doc(db, 'libraries', libraryCode, 'trips', tripCode);
        const existing = await getDoc(libraryTripRef);
        if (existing.exists()) {
          const currentData = existing.data();
          await setDoc(libraryTripRef, {
            ...currentData,
            meta: {
              ...(currentData.meta || {}),
              ...updates
            }
          }, { merge: true });
        }
      }

      set((s) => ({
        libraryTrips: s.libraryTrips.map((t) => 
          t.tripCode === tripCode 
            ? { ...t, meta: { ...t.meta, ...updates } }
            : t
        )
      }));
    },

    removeTripFromLibrary: async (libraryCode: string, tripCode: string) => {
      const libraryTripRef = doc(db, 'libraries', libraryCode, 'trips', tripCode);
      await deleteDoc(libraryTripRef);
      // Оптимистичное удаление локально: снапшот может запаздывать,
      // а пустой ответ сервера подавляется guard-ом hasServerSnapshot.
      set((s) => ({
        libraryTrips: s.libraryTrips.filter((t) => t.tripCode !== tripCode)
      }));
    },

    restartLibrarySubscription: () => {
      const code = currentSubscribedLibraryCode;
      if (!code) return;
      if (unsubLibrary) {
        unsubLibrary();
        unsubLibrary = null;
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
      currentSubscribedLibraryCode = libraryCode;
      hasServerSnapshot = false;

      const q = query(collection(db, 'libraries', libraryCode, 'trips'));
      unsubLibrary = onSnapshot(q, (snapshot) => {
        const trips: LibraryTrip[] = [];
        snapshot.forEach((doc) => {
          const safe = toSafeTrip(doc.data(), doc.id);
          if (safe) trips.push(safe);
        });
        // Sort by addedAt descending
        trips.sort((a, b) => b.addedAt - a.addedAt);

        // Первый пустой снапшот не должен миганием затирать локальный список:
        // держим персист-данные, пока сервер не подтвердит реальное состояние.
        if (trips.length === 0 && !hasServerSnapshot) {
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

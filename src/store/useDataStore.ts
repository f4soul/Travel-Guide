import { create } from 'zustand';
import { 
  collection, 
  doc, 
  onSnapshot, 
  query, 
  orderBy,
  setDoc,
  deleteDoc,
  updateDoc,
  getDoc,
  writeBatch
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { useAppStore } from './useAppStore';
import { useUiStore } from './useUiStore';
import {
  useLibraryStore,
  getLocalGuideVersionSync,
  setLocalGuideVersionSync,
  type TripMeta,
} from './useLibraryStore';
import { resolveBookmarkSection, normalizeTitle } from '../lib/sectionMatcher';

export interface Attachment {
  fileId: string;
  name: string;
  type: string;
  thumbnail?: string; // Short base64 preview for images
}

export interface Bookmark {
  id: string;
  sectionId?: string;
  title: string;
  authorId: string;
  authorName: string;
  authorKey?: string;
  authorColor?: string;
  authorPhotoUrl?: string | null;
  authorAvatarPreset?: string | null;
  uidLocked?: boolean;
  createdAt: number;
}

export interface Note {
  id: string;
  sectionId: string;
  title: string;
  parentTitle?: string | null;
  text: string;
  authorId: string;
  authorName: string;
  authorKey: string;
  authorColor?: string;
  authorPhotoUrl?: string | null;
  authorAvatarPreset?: string | null;
  uidLocked?: boolean;
  createdAt: number;
  updatedAt: number;
  attachments?: Attachment[];
  location?: { lat: number, lng: number, name?: string };
}

interface DataState {
  bookmarks: Bookmark[];
  notes: Note[];
  
  // Subscriptions
  subscribeToTripData: (tripCode: string) => () => void;
  
  // Actions
  toggleBookmark: (sectionId: string, title: string) => Promise<void>;
  addNote: (
    sectionId: string, 
    title: string, 
    text: string, 
    attachments?: Attachment[], 
    location?: { lat: number, lng: number, name?: string } | null,
    parentTitle?: string
  ) => Promise<void>;
  updateNote: (noteId: string, text: string, attachments?: Attachment[]) => Promise<void>;
  reassignNoteSection: (noteId: string, newSectionId: string, newTitle: string, newParentTitle?: string) => Promise<void>;
  reassignSectionNotes: (notesToUpdate: Note[], newSectionId: string, newTitle: string, newParentTitle?: string) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;
  uploadFileChunked: (file: File) => Promise<Attachment>;
  getFileData: (fileId: string) => Promise<string | null>;
}

/**
 * Владение заметкой/закладкой (P1.1, анти-угон авторства):
 *  — точное совпадение authorId с текущим uid;
 *  — legacy-заметки без authorId (старые версии приложения) считаются общими;
 *  — при заданном authorId совпадение имён (authorKey/authorName) правами владения НЕ является:
 *    два путешественника с одинаковым именем не могут редактировать заметки друг друга.
 * Имя используется исключительно для отображения.
 */
export const isItemOwner = (
  item: Note | Bookmark | undefined,
  userUid: string | null,
  userName: string | null,
  linkedUidsOverride?: string[]
) => {
  if (!item || !userUid) return false;
  if (item.authorId === userUid) return true;
  const linkedUids = linkedUidsOverride ?? useAppStore.getState().linkedUids;
  if (item.authorId && Array.isArray(linkedUids) && linkedUids.includes(item.authorId)) {
    return true;
  }
  if (!item.authorId) return true; // Legacy fallback: элементы, созданные до появления authorId
  // Для старых закладок (до появления полей authorAvatarPreset/authorPhotoUrl на закладках)
  // поддерживаем мгновенное распознавание автора до завершения фонового бэкфилла v3
  if (
    !('text' in item) &&
    item.authorAvatarPreset === undefined &&
    item.authorPhotoUrl === undefined &&
    userName &&
    item.authorName &&
    item.authorName.trim().toLowerCase() === userName.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
};

export const useDataStore = create<DataState>((set, get) => {
  let currentSubscribedTripCode: string | null = null;
  let unsubBookmarks: (() => void) | null = null;
  let unsubNotes: (() => void) | null = null;
  let unsubTripMeta: (() => void) | null = null;

  // We define helper functions outside for cleaner state
  const getBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error ?? new Error('Не удалось прочитать файл'));
    });
  };

  const getThumbnailBase64 = (file: File): Promise<string | undefined> => {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/')) {
        resolve(undefined);
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const max = 150;
          if (width > height) {
            if (width > max) {
              height *= max / width;
              width = max;
            }
          } else {
            if (height > max) {
              width *= max / height;
              height = max;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.6));
          } else {
            resolve(undefined);
          }
        };
        img.onerror = () => resolve(undefined);
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const tripDataMemoryCache = new Map<string, { bookmarks: Bookmark[]; notes: Note[] }>();

  return {
    bookmarks: [],
    notes: [],

    subscribeToTripData: (tripCode: string) => {
      // If already subscribed to this exact trip, avoid reconnecting and dropping active stream
      if (currentSubscribedTripCode === tripCode && unsubBookmarks && unsubNotes && unsubTripMeta) {
        return () => {
          if (unsubBookmarks) unsubBookmarks();
          if (unsubNotes) unsubNotes();
          if (unsubTripMeta) unsubTripMeta();
          unsubBookmarks = null;
          unsubNotes = null;
          unsubTripMeta = null;
          currentSubscribedTripCode = null;
        };
      }

      // Clear previous subscriptions
      if (unsubBookmarks) unsubBookmarks();
      if (unsubNotes) unsubNotes();
      if (unsubTripMeta) unsubTripMeta();
      currentSubscribedTripCode = tripCode;

      // Immediately restore cached bookmarks/notes for this trip (or reset to empty)
      // so old trip badges never linger while Firestore snapshot loads
      const cachedTripData = tripDataMemoryCache.get(tripCode);
      set({
        bookmarks: cachedTripData ? cachedTripData.bookmarks : [],
        notes: cachedTripData ? cachedTripData.notes : [],
      });

      const bookmarksRef = collection(db, 'trips', tripCode, 'bookmarks');
      const bookmarksQuery = query(bookmarksRef, orderBy('createdAt', 'desc'));
      
      unsubBookmarks = onSnapshot(bookmarksQuery, (snapshot) => {
        const bookmarksData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Bookmark[];
        const prev = tripDataMemoryCache.get(tripCode);
        tripDataMemoryCache.set(tripCode, {
          bookmarks: bookmarksData,
          notes: prev ? prev.notes : get().notes,
        });
        set({ bookmarks: bookmarksData });
      }, (error) => {
        console.warn("Error fetching bookmarks:", error);
      });

      const notesRef = collection(db, 'trips', tripCode, 'notes');
      const notesQuery = query(notesRef, orderBy('createdAt', 'desc'));
      
      unsubNotes = onSnapshot(notesQuery, (snapshot) => {
        const notesData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Note[];
        const prev = tripDataMemoryCache.get(tripCode);
        tripDataMemoryCache.set(tripCode, {
          bookmarks: prev ? prev.bookmarks : get().bookmarks,
          notes: notesData,
        });
        set({ notes: notesData });
      }, (error) => {
        console.warn("Error fetching notes:", error);
      });

      // Подписка на лёгкий документ метаданных поездки (`trips/{tripCode}/meta/info`):
      // мгновенно отслеживает обновление текста путеводителя (`guideUpdatedAt`), названия, цветов и статуса защиты
      // при одновременной работе на двух устройствах без лишнего скачивания тяжёлых чанков гайда.
      const metaInfoRef = doc(db, 'trips', tripCode, 'meta', 'info');
      unsubTripMeta = onSnapshot(metaInfoRef, (snap) => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        const remoteMeta = snap.data() as TripMeta;
        useLibraryStore.getState().applyRemoteTripMetaUpdate(tripCode, remoteMeta);

        if (typeof remoteMeta.guideUpdatedAt === 'number' && remoteMeta.guideUpdatedAt > 0) {
          const localTs = getLocalGuideVersionSync(tripCode);
          if (localTs === 0) {
            // Инициализируем локальную метку версии без повторного скачивания, если гайд уже загружен
            setLocalGuideVersionSync(tripCode, remoteMeta.guideUpdatedAt);
          } else if (remoteMeta.guideUpdatedAt > localTs) {
            setLocalGuideVersionSync(tripCode, remoteMeta.guideUpdatedAt);
            useAppStore.getState().triggerGuideRefresh();
          }
        }
      }, () => {
        // ignore meta listener errors
      });

      // Return cleanup function
      return () => {
        if (currentSubscribedTripCode === tripCode) {
          if (unsubBookmarks) unsubBookmarks();
          if (unsubNotes) unsubNotes();
          if (unsubTripMeta) unsubTripMeta();
          unsubBookmarks = null;
          unsubNotes = null;
          unsubTripMeta = null;
          currentSubscribedTripCode = null;
        }
      };
    },

    toggleBookmark: async (sectionId: string, title: string) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!state.tripCode || !currentUid) {
        console.warn("Missing tripCode or userUid", state.tripCode, currentUid);
        import('../lib/toast').then(({ showToast }) => showToast('Ошибка: не удалось авторизоваться'));
        return;
      }

      const tripCode = state.tripCode;
      const previousBookmarks = get().bookmarks;
      const headers = useUiStore.getState().headers;
      const newId = `${sectionId}_${currentUid}`;
      const normTargetTitle = normalizeTitle(title);

      const matchesTargetSection = (b: Bookmark) => {
        if (b.id === newId || b.id === sectionId || b.sectionId === sectionId) {
          return true;
        }
        if (headers.length > 0) {
          const res = resolveBookmarkSection(b, headers);
          if (!res.isOrphan && res.resolvedId === sectionId) {
            return true;
          }
        }
        if (normTargetTitle && normalizeTitle(b.title) === normTargetTitle) {
          return true;
        }
        return false;
      };

      const ownedMatches = previousBookmarks.filter(
        (b) => isItemOwner(b, currentUid, state.userName) && matchesTargetSection(b)
      );
      const existingBookmarks =
        ownedMatches.length > 0
          ? ownedMatches
          : previousBookmarks.filter((b) => matchesTargetSection(b));

      const now = Date.now();
      const existingIds = new Set(existingBookmarks.map((b) => b.id));

      // 1. Оптимистичное мгновенное обновление UI на текущем устройстве (0мс)
      const nextBookmarks: Bookmark[] =
        existingBookmarks.length > 0
          ? previousBookmarks.filter((b) => !existingIds.has(b.id))
          : [
              {
                id: newId,
                sectionId,
                title,
                authorId: currentUid,
                uidLocked: true,
                authorName: state.userName || 'Аноним',
                authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
                authorColor: state.userColor || '#f87171',
                authorPhotoUrl: state.userPhotoUrl || null,
                authorAvatarPreset: state.userAvatarPreset || null,
                createdAt: now,
              },
              ...previousBookmarks,
            ];

      set({ bookmarks: nextBookmarks });
      const prevCache = tripDataMemoryCache.get(tripCode);
      tripDataMemoryCache.set(tripCode, {
        bookmarks: nextBookmarks,
        notes: prevCache ? prevCache.notes : get().notes,
      });

      // 2. Запись в Firestore с откатом при ошибке
      try {
        if (existingBookmarks.length > 0) {
          await Promise.all(
            existingBookmarks.map((b) =>
              deleteDoc(doc(db, 'trips', tripCode, 'bookmarks', b.id))
            )
          );
        } else {
          await setDoc(doc(db, 'trips', tripCode, 'bookmarks', newId), {
            sectionId,
            title,
            authorId: currentUid,
            uidLocked: true,
            authorName: state.userName || 'Аноним',
            authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
            authorColor: state.userColor || '#f87171',
            authorPhotoUrl: state.userPhotoUrl || null,
            authorAvatarPreset: state.userAvatarPreset || null,
            createdAt: now,
          });
        }
      } catch (e) {
        console.warn("Error toggling bookmark:", e);
        set({ bookmarks: previousBookmarks });
        const rollbackCache = tripDataMemoryCache.get(tripCode);
        tripDataMemoryCache.set(tripCode, {
          bookmarks: previousBookmarks,
          notes: rollbackCache ? rollbackCache.notes : get().notes,
        });
      }
    },

    addNote: async (
      sectionId: string, 
      title: string, 
      text: string, 
      attachments: Attachment[] = [], 
      location: { lat: number, lng: number, name?: string } | null = null,
      parentTitle?: string
    ) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!state.tripCode || !currentUid) return;

      const noteDocRef = doc(collection(db, 'trips', state.tripCode, 'notes'));
      const noteId = noteDocRef.id;
      const now = Date.now();

      const newNote: Note = {
        id: noteId,
        sectionId,
        title,
        parentTitle: parentTitle || null,
        text,
        authorId: currentUid,
        authorName: state.userName || 'Аноним',
        authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
        authorColor: state.userColor || '#f87171',
        authorPhotoUrl: state.userPhotoUrl || null,
        authorAvatarPreset: state.userAvatarPreset || null,
        uidLocked: true,
        createdAt: now,
        updatedAt: now,
        attachments,
        ...(location ? { location } : {})
      };

      // 1. Optimistic update: show instantly on the local device
      const previousNotes = get().notes;
      set({ notes: [newNote, ...previousNotes] });

      // 2. Direct Firestore push
      try {
        const noteData: Record<string, any> = {
          sectionId,
          title,
          parentTitle: parentTitle || null,
          text,
          authorId: currentUid,
          uidLocked: true,
          authorName: state.userName || 'Аноним',
          authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
          authorColor: state.userColor || '#f87171',
          authorPhotoUrl: state.userPhotoUrl || null,
          authorAvatarPreset: state.userAvatarPreset || null,
          createdAt: now,
          updatedAt: now,
          attachments
        };
        if (location) noteData.location = location;

        await setDoc(noteDocRef, noteData);
      } catch (e) {
        console.warn("Error adding note:", e);
        // Rollback on failure
        set({ notes: previousNotes });
        throw e;
      }
    },

    updateNote: async (noteId: string, text: string, attachments: Attachment[] = []) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      const note = get().notes.find((item) => item.id === noteId);
      if (!state.tripCode || !currentUid || !isItemOwner(note, currentUid, state.userName)) return;

      const previousNotes = get().notes;
      const now = Date.now();

      // 1. Optimistic update: render immediately on the local device
      set({
        notes: previousNotes.map((item) =>
          item.id === noteId ? { ...item, text, attachments, updatedAt: now } : item
        )
      });

      // 2. Direct Firestore update
      const noteRef = doc(db, 'trips', state.tripCode, 'notes', noteId);
      try {
        await updateDoc(noteRef, {
          text,
          attachments,
          updatedAt: now
        });
      } catch (e) {
        console.warn("Error updating note:", e);
        set({ notes: previousNotes });
        throw e;
      }
    },

    reassignNoteSection: async (
      noteId: string, 
      newSectionId: string, 
      newTitle: string, 
      newParentTitle?: string
    ) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      const note = get().notes.find((item) => item.id === noteId);
      if (!state.tripCode || !currentUid || !isItemOwner(note, currentUid, state.userName)) return;

      const previousNotes = get().notes;
      const now = Date.now();

      // 1. Optimistic update
      set({
        notes: previousNotes.map((item) =>
          item.id === noteId 
            ? { ...item, sectionId: newSectionId, title: newTitle, parentTitle: newParentTitle || null, updatedAt: now }
            : item
        )
      });

      // 2. Firestore update
      const noteRef = doc(db, 'trips', state.tripCode, 'notes', noteId);
      try {
        await updateDoc(noteRef, {
          sectionId: newSectionId,
          title: newTitle,
          parentTitle: newParentTitle || null,
          updatedAt: now
        });
      } catch (e) {
        console.warn("Error reassigning note section:", e);
        set({ notes: previousNotes });
        throw e;
      }
    },

    reassignSectionNotes: async (
      notesToUpdate: Note[], 
      newSectionId: string, 
      newTitle: string, 
      newParentTitle?: string
    ) => {
      const state = useAppStore.getState();
      if (!state.tripCode || notesToUpdate.length === 0) return;

      const previousNotes = get().notes;
      const now = Date.now();
      const idsToUpdate = new Set(notesToUpdate.map((n) => n.id));

      // 1. Optimistic update
      set({
        notes: previousNotes.map((item) =>
          idsToUpdate.has(item.id)
            ? { ...item, sectionId: newSectionId, title: newTitle, parentTitle: newParentTitle || null, updatedAt: now }
            : item
        )
      });

      // 2. Batch update in Firestore
      try {
        const batch = writeBatch(db);
        for (const note of notesToUpdate) {
          const noteRef = doc(db, 'trips', state.tripCode, 'notes', note.id);
          batch.update(noteRef, {
            sectionId: newSectionId,
            title: newTitle,
            parentTitle: newParentTitle || null,
            updatedAt: now
          });
        }
        await batch.commit();
      } catch (e) {
        console.warn("Error reassigning notes batch:", e);
        set({ notes: previousNotes });
        throw e;
      }
    },

    deleteNote: async (noteId: string) => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      const note = get().notes.find((item) => item.id === noteId);
      if (!note || !state.tripCode || !currentUid || !isItemOwner(note, currentUid, state.userName)) return;

      // 1. Optimistic local removal
      const previousNotes = get().notes;
      set({ notes: previousNotes.filter((item) => item.id !== noteId) });

      const noteRef = doc(db, 'trips', state.tripCode, 'notes', noteId);
      try {
        // 2. Delete the note document FIRST so all other devices observe the deletion immediately!
        await deleteDoc(noteRef);

        // 3. Asynchronously clean up any attached files and chunks in the background without blocking sync
        if (note.attachments && note.attachments.length > 0) {
          const tripCode = state.tripCode;
          (async () => {
            for (const att of note.attachments!) {
              try {
                const fileRef = doc(db, 'trips', tripCode, 'files', att.fileId);
                const fileSnap = await getDoc(fileRef);
                if (fileSnap.exists()) {
                  const numChunks = fileSnap.data().numChunks || 0;
                  const chunkDeletions: Promise<any>[] = [];
                  for (let c = 0; c < numChunks; c++) {
                    chunkDeletions.push(
                      deleteDoc(doc(db, 'trips', tripCode, 'files', att.fileId, 'chunks', c.toString())).catch(() => {})
                    );
                  }
                  await Promise.all(chunkDeletions);
                  await deleteDoc(fileRef).catch(() => {});
                }
              } catch (err) {
                console.warn("Failed to clean up attachment", att.fileId, err);
              }
            }
          })();
        }
      } catch (e) {
        console.warn("Error deleting note:", e);
        set({ notes: previousNotes });
        throw e;
      }
    },

    uploadFileChunked: async (file: File): Promise<Attachment> => {
      const state = useAppStore.getState();
      const currentUid = auth.currentUser?.uid || state.userUid;
      if (!state.tripCode || !currentUid) throw new Error("No trip code or user UID");

      const fileId = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const base64 = await getBase64(file);
      const thumbnail = await getThumbnailBase64(file);
      const chunkSize = 600000; // Safe margin below 1MB limit for Firestore documents
      const numChunks = Math.ceil(base64.length / chunkSize);
      
      const fileRef = doc(db, 'trips', state.tripCode, 'files', fileId);
      
      const chunkUploads: Promise<any>[] = [];
      for (let c = 0; c < numChunks; c++) {
        const chunkRef = doc(db, 'trips', state.tripCode, 'files', fileId, 'chunks', c.toString());
        chunkUploads.push(
          setDoc(chunkRef, { 
            data: base64.substring(c * chunkSize, (c + 1) * chunkSize), 
            authorId: currentUid,
            authorName: state.userName || 'Аноним',
            authorKey: (state.userName || 'Аноним').trim().toLowerCase()
          })
        );
      }
      await Promise.all(chunkUploads);
      
      await setDoc(fileRef, {
        name: file.name,
        type: file.type,
        numChunks: numChunks,
        authorId: currentUid,
        authorName: state.userName || 'Аноним',
        authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
        createdAt: Date.now()
      });

      return {
        fileId,
        name: file.name,
        type: file.type,
        thumbnail
      };
    },

    getFileData: async (fileId: string): Promise<string | null> => {
      const state = useAppStore.getState();
      if (!state.tripCode) return null;

      try {
        const fileRef = doc(db, 'trips', state.tripCode, 'files', fileId);
        const fileDoc = await getDoc(fileRef);
        
        if (!fileDoc.exists()) {
          return null;
        }
        
        const numChunks = fileDoc.data().numChunks;
        const chunkPromises: Promise<any>[] = [];
        
        for (let i = 0; i < numChunks; i++) {
          chunkPromises.push(getDoc(doc(db, 'trips', state.tripCode, 'files', fileId, 'chunks', i.toString())));
        }

        const chunkDocs = await Promise.all(chunkPromises);
        let base64 = '';
        for (const chunkDoc of chunkDocs) {
          if (chunkDoc.exists()) {
            base64 += String(chunkDoc.data().data ?? '');
          }
        }
        
        return base64;
      } catch (error) {
        console.warn("Error fetching file data:", error);
        return null;
      }
    }
  };
});

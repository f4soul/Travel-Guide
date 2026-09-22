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

export const isItemOwner = (item: Note | Bookmark | undefined, userUid: string | null, userName: string | null) => {
  if (!item || !userUid) return false;
  if (item.authorId === userUid) return true;
  if (!item.authorId) return true; // Legacy fallback
  const currentKey = userName ? userName.trim().toLowerCase() : '';
  if (currentKey && (item as any).authorKey && (item as any).authorKey === currentKey) return true;
  if (currentKey && item.authorName && item.authorName.trim().toLowerCase() === currentKey) return true;
  return false;
};

export const useDataStore = create<DataState>((set, get) => {
  let currentSubscribedTripCode: string | null = null;
  let unsubBookmarks: (() => void) | null = null;
  let unsubNotes: (() => void) | null = null;

  // We define helper functions outside for cleaner state
  const getBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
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

  return {
    bookmarks: [],
    notes: [],

    subscribeToTripData: (tripCode: string) => {
      // If already subscribed to this exact trip, avoid reconnecting and dropping active stream
      if (currentSubscribedTripCode === tripCode && unsubBookmarks && unsubNotes) {
        return () => {
          if (unsubBookmarks) unsubBookmarks();
          if (unsubNotes) unsubNotes();
          unsubBookmarks = null;
          unsubNotes = null;
          currentSubscribedTripCode = null;
        };
      }

      // Clear previous subscriptions
      if (unsubBookmarks) unsubBookmarks();
      if (unsubNotes) unsubNotes();
      currentSubscribedTripCode = tripCode;

      const bookmarksRef = collection(db, 'trips', tripCode, 'bookmarks');
      const bookmarksQuery = query(bookmarksRef, orderBy('createdAt', 'desc'));
      
      unsubBookmarks = onSnapshot(bookmarksQuery, (snapshot) => {
        const bookmarksData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Bookmark[];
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
        set({ notes: notesData });
      }, (error) => {
        console.warn("Error fetching notes:", error);
      });

      // Return cleanup function
      return () => {
        if (currentSubscribedTripCode === tripCode) {
          if (unsubBookmarks) unsubBookmarks();
          if (unsubNotes) unsubNotes();
          unsubBookmarks = null;
          unsubNotes = null;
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

      const currentBookmarks = get().bookmarks;
      const newId = `${sectionId}_${currentUid}`;
      
      // Allow checking for legacy bookmarks that might have just used sectionId
      const existingBookmark = currentBookmarks.find(b => 
        isItemOwner(b, currentUid, state.userName) && (
          b.id === newId || 
          b.id === sectionId || 
          b.sectionId === sectionId
        )
      );

      try {
        if (existingBookmark) {
          await deleteDoc(doc(db, 'trips', state.tripCode, 'bookmarks', existingBookmark.id));
        } else {
          // Use setDoc instead of addDoc to force the document ID to be newId
          await setDoc(doc(db, 'trips', state.tripCode, 'bookmarks', newId), {
            sectionId,
            title,
            authorId: currentUid,
            authorName: state.userName || 'Аноним',
            authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
            authorColor: state.userColor || '#f87171',
            createdAt: Date.now()
          });
        }
      } catch (e) {
        console.warn("Error toggling bookmark:", e);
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
          authorName: state.userName || 'Аноним',
          authorKey: (state.userName || 'Аноним').trim().toLowerCase(),
          authorColor: state.userColor || '#f87171',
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

      const fileId = Date.now() + '_' + Math.random().toString(36).substring(2, 7);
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
            base64 += chunkDoc.data().data;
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

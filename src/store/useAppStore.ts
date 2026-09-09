import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

type Theme = 'light' | 'dark';

interface AppState {
  theme: Theme;
  libraryCode: string | null;
  tripCode: string | null;
  userName: string | null;
  userColor: string | null;
  userUid: string | null;
  globalLocation: { lat: number; lng: number; name?: string; source?: string } | null;
  isAuthReady: boolean;
  mapProvider: 'pending' | 'google' | 'leaflet';
  setMapProvider: (provider: 'pending' | 'google' | 'leaflet') => void;
  guideRefreshTrigger: number;
  setTheme: (theme: Theme) => void;
  setLibraryCode: (code: string | null) => void;
  setTripCode: (code: string | null) => void;
  setUserName: (name: string | null) => void;
  setUserColor: (color: string | null) => void;
  setUserUid: (uid: string | null) => void;
  setGlobalLocation: (loc: { lat: number; lng: number; name?: string; source?: string } | null) => void;
  setAuthReady: (ready: boolean) => void;
  logout: () => void;
  triggerGuideRefresh: () => void;
  registerAuthor: (name?: string | null, code?: string | null) => Promise<boolean>;
}

export const registerAuthor = async (name?: string | null, code?: string | null) => {
  const state = useAppStore.getState();
  const userName = name || state.userName;
  const tripCode = code || state.tripCode;
  const uid = auth.currentUser?.uid || state.userUid;

  if (!uid || !userName || !tripCode) return false;

  let color = state.userColor;
  if (!color) {
      const colors = ['#f87171', '#fb923c', '#fbbf24', '#a3e635', '#4ade80', '#2dd4bf', '#38bdf8', '#818cf8', '#a78bfa', '#e879f9', '#f472b6'];
      color = colors[Math.floor(Math.random() * colors.length)];
      useAppStore.getState().setUserColor(color);
  }

  try {
    const authorKey = userName.trim().toLowerCase();
    const authorRef = doc(db, 'trips', tripCode, 'authors', authorKey);
    await setDoc(authorRef, {
      name: userName.trim(),
      uids: arrayUnion(uid),
      color: color
    }, { merge: true });
    localStorage.removeItem('authorLinkPending');
    return true;
  } catch (e) {
    console.warn("registerAuthor error:", e);
    localStorage.setItem('authorLinkPending', 'true');
    return false;
  }
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'light',
      libraryCode: null,
      tripCode: null,
      userName: null,
      userColor: null,
      userUid: null,
      globalLocation: null,
      isAuthReady: false,
      mapProvider: 'google',
      setMapProvider: (provider) => set({ mapProvider: provider }),
      guideRefreshTrigger: 0,
      setTheme: (theme) => {
        set({ theme });
        let metaThemeColor = document.getElementById('theme-color-meta');
        if (!metaThemeColor) {
          metaThemeColor = document.createElement('meta');
          metaThemeColor.id = 'theme-color-meta';
          metaThemeColor.setAttribute('name', 'theme-color');
          document.head.appendChild(metaThemeColor);
        }
        if (theme === 'dark') {
          document.documentElement.classList.add('dark');
          metaThemeColor.setAttribute('content', '#171412');
        } else {
          document.documentElement.classList.remove('dark');
          metaThemeColor.setAttribute('content', '#faf8f5');
        }
      },
      setLibraryCode: (code) => set({ libraryCode: code }),
      setTripCode: (code) => set({ tripCode: code }),
      setUserName: (name) => set({ userName: name }),
      setUserColor: (color) => set({ userColor: color }),
      setUserUid: (uid) => set({ userUid: uid }),
      setGlobalLocation: (loc) => set({ globalLocation: loc }),
      setAuthReady: (ready) => set({ isAuthReady: ready }),
      logout: () => set({ tripCode: null, userName: null, userColor: null, userUid: null, libraryCode: null }),
      triggerGuideRefresh: () => set((state) => ({ guideRefreshTrigger: state.guideRefreshTrigger + 1 })),
      registerAuthor: (name, code) => registerAuthor(name, code),
    }),
    {
      name: 'travel-guide-storage',
      partialize: (state) => ({
        theme: state.theme,
        libraryCode: state.libraryCode,
        tripCode: state.tripCode,
        userName: state.userName,
        userColor: state.userColor,
        globalLocation: state.globalLocation,
      }), // Persist these fields across cold restarts
      onRehydrateStorage: () => (state) => {

        // Apply theme on initial load
        if (state) {
          let metaThemeColor = document.getElementById('theme-color-meta');
          if (!metaThemeColor) {
            metaThemeColor = document.createElement('meta');
            metaThemeColor.id = 'theme-color-meta';
            metaThemeColor.setAttribute('name', 'theme-color');
            document.head.appendChild(metaThemeColor);
          }
          if (state.theme === 'dark') {
            document.documentElement.classList.add('dark');
            metaThemeColor.setAttribute('content', '#171412');
          } else {
            document.documentElement.classList.remove('dark');
            metaThemeColor.setAttribute('content', '#faf8f5');
          }
        }
      }
    }
  )
);


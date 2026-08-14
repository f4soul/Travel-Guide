import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

type Theme = 'light' | 'dark';

interface AppState {
  theme: Theme;
  tripCode: string | null;
  userName: string | null;
  userUid: string | null;
  isAuthReady: boolean;
  setTheme: (theme: Theme) => void;
  setTripCode: (code: string | null) => void;
  setUserName: (name: string | null) => void;
  setUserUid: (uid: string | null) => void;
  setAuthReady: (ready: boolean) => void;
  logout: () => void;
  registerAuthor: (name?: string | null, code?: string | null) => Promise<boolean>;
}

export const registerAuthor = async (name?: string | null, code?: string | null) => {
  const state = useAppStore.getState();
  const userName = name || state.userName;
  const tripCode = code || state.tripCode;
  const uid = auth.currentUser?.uid || state.userUid;

  if (!uid || !userName || !tripCode) return false;

  try {
    const authorKey = userName.trim().toLowerCase();
    const authorRef = doc(db, 'trips', tripCode, 'authors', authorKey);
    await setDoc(authorRef, {
      name: userName.trim(),
      uids: arrayUnion(uid)
    }, { merge: true });
    localStorage.removeItem('authorLinkPending');
    return true;
  } catch (e) {
    console.error("registerAuthor error:", e);
    localStorage.setItem('authorLinkPending', 'true');
    return false;
  }
};

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'light',
      tripCode: null,
      userName: null,
      userUid: null,
      isAuthReady: false,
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
      setTripCode: (code) => set({ tripCode: code }),
      setUserName: (name) => set({ userName: name }),
      setUserUid: (uid) => set({ userUid: uid }),
      setAuthReady: (ready) => set({ isAuthReady: ready }),
      logout: () => set({ tripCode: null, userName: null, userUid: null }),
      registerAuthor: (name, code) => registerAuthor(name, code),
    }),
    {
      name: 'travel-guide-storage',
      partialize: (state) => ({ theme: state.theme, tripCode: state.tripCode, userName: state.userName }), // Only persist these fields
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


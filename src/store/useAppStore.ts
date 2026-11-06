import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { doc, setDoc, arrayUnion, writeBatch } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

type Theme = 'light' | 'dark';

export const ALLOWED_READING_FONT_SIZES = ['15px', '17px', '19px', '22px'] as const;

export function normalizeReadingFontSize(size: string | null | undefined): string {
  if (size && (ALLOWED_READING_FONT_SIZES as readonly string[]).includes(size)) {
    return size;
  }
  return '17px';
}

export function getInitialReadingFontSizeSync(): string {
  if (typeof window === 'undefined') return '17px';
  try {
    const direct = localStorage.getItem('reading_font_size') || localStorage.getItem('guide_font_size');
    if (direct && (ALLOWED_READING_FONT_SIZES as readonly string[]).includes(direct)) {
      return direct;
    }
    const persistedRaw = localStorage.getItem('travel-guide-storage');
    if (persistedRaw) {
      const parsed = JSON.parse(persistedRaw) as { state?: { readingFontSize?: string } };
      const fromState = parsed?.state?.readingFontSize;
      if (fromState && (ALLOWED_READING_FONT_SIZES as readonly string[]).includes(fromState)) {
        return fromState;
      }
    }
  } catch {
    // ignore storage errors
  }
  return '17px';
}

export function applyReadingFontSizeSync(size: string | null | undefined): string {
  const normalized = normalizeReadingFontSize(size);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--reading-font-size', normalized);
    document.documentElement.style.setProperty('--font-size-base', normalized);
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('reading_font_size', normalized);
      localStorage.setItem('guide_font_size', normalized);
    } catch {
      // ignore storage errors
    }
  }
  return normalized;
}

interface AppState {
  theme: Theme;
  readingFontSize: string;
  libraryCode: string | null;
  tripCode: string | null;
  userName: string | null;
  userColor: string | null;
  userUid: string | null;
  linkedUids: string[];
  userEmail: string | null;
  userPhotoUrl: string | null;
  userAvatarPreset: string | null;
  authProvider: string | null;
  emailVerified: boolean | null;
  isAnonymous: boolean;
  globalLocation: { lat: number; lng: number; name?: string; source?: string } | null;
  isAuthReady: boolean;
  mapProvider: 'pending' | 'google' | 'leaflet';
  setMapProvider: (provider: 'pending' | 'google' | 'leaflet') => void;
  guideRefreshTrigger: number;
  setTheme: (theme: Theme) => void;
  setReadingFontSize: (size: string) => void;
  setLibraryCode: (code: string | null) => void;
  setTripCode: (code: string | null) => void;
  setUserName: (name: string | null) => void;
  setUserColor: (color: string | null) => void;
  setUserAvatarPreset: (preset: string | null) => void;
  setUserUid: (uid: string | null) => void;
  setLinkedUids: (uids: string[]) => void;
  setAuthAccount: (account: {
    uid: string | null;
    email?: string | null;
    photoUrl?: string | null;
    provider?: string | null;
    isAnonymous?: boolean;
    /** Если не передан — предыдущее значение сохраняется (обратная совместимость вызовов). */
    emailVerified?: boolean | null;
  }) => void;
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

  const allUids = Array.from(new Set([uid, ...(state.linkedUids || [])].filter(Boolean)));

  try {
    const authorKey = userName.trim().toLowerCase();
    const authorRef = doc(db, 'trips', tripCode, 'authors', authorKey);
    await setDoc(authorRef, {
      name: userName.trim(),
      uids: arrayUnion(...allUids),
      color: color,
      ...(state.userPhotoUrl ? { photoUrl: state.userPhotoUrl } : {}),
      ...(state.userAvatarPreset ? { avatarPreset: state.userAvatarPreset } : {}),
      updatedAt: Date.now(),
    }, { merge: true });
    localStorage.removeItem('authorLinkPending');
    return true;
  } catch (e) {
    console.warn("registerAuthor error:", e);
    localStorage.setItem('authorLinkPending', 'true');
    return false;
  }
};

/**
 * Пакетная регистрация автора сразу в нескольких поездках (P1.2):
 * один writeBatch-коммит вместо последовательного setDoc на каждую поездку.
 * Документ автора по-прежнему `trips/{code}/authors/{authorKey}` (merge + arrayUnion uid).
 * Возвращает true, если все пакеты успешно закоммичены.
 */
export const registerAuthorsInTrips = async (
  name?: string | null,
  codes: string[] = [],
  extraUids: string[] = []
) => {
  const state = useAppStore.getState();
  const userName = (name || state.userName || '').trim();
  const uid = auth.currentUser?.uid || state.userUid;
  const uniqueCodes = Array.from(new Set(codes.filter(Boolean)));

  if (!uid || !userName || uniqueCodes.length === 0) return false;

  let color = state.userColor;
  if (!color) {
    const colors = ['#f87171', '#fb923c', '#fbbf24', '#a3e635', '#4ade80', '#2dd4bf', '#38bdf8', '#818cf8', '#a78bfa', '#e879f9', '#f472b6'];
    color = colors[Math.floor(Math.random() * colors.length)];
    useAppStore.getState().setUserColor(color);
  }

  const allUids = Array.from(
    new Set([uid, ...(state.linkedUids || []), ...extraUids].filter(Boolean))
  );
  const authorKey = userName.toLowerCase();
  try {
    let batch = writeBatch(db);
    let ops = 0;
    for (const tripCode of uniqueCodes) {
      batch.set(
        doc(db, 'trips', tripCode, 'authors', authorKey),
        {
          name: userName,
          uids: arrayUnion(...allUids),
          color: color,
          ...(state.userPhotoUrl ? { photoUrl: state.userPhotoUrl } : {}),
          ...(state.userAvatarPreset ? { avatarPreset: state.userAvatarPreset } : {}),
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      ops++;
      // Лимит пакета Firestore — 500 операций; коммитим с запасом
      if (ops >= 450) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();
    localStorage.removeItem('authorLinkPending');
    return true;
  } catch (e) {
    console.warn('registerAuthorsInTrips error:', e);
    localStorage.setItem('authorLinkPending', 'true');
    return false;
  }
};

export function persistTripAccentsSync(tripCode: string, light: string, dark: string): void {
  if (!tripCode || !light || !dark) return;
  try {
    localStorage.setItem(`nomadic_trip_accents_${tripCode}`, JSON.stringify({ light, dark }));
  } catch {
    // ignore storage errors
  }
}

export function applyStoredTripAccentsSync(tripCode: string | null | undefined): boolean {
  if (!tripCode || typeof document === 'undefined') return false;
  try {
    const applyPair = (light: string, dark: string) => {
      document.documentElement.style.setProperty('--accent-color-light', light);
      document.documentElement.style.setProperty('--accent-color-dark', dark);
      document.documentElement.style.setProperty('--trip-accent', light);
      document.documentElement.style.setProperty('--trip-accent-dark', dark);
    };

    const cachedRaw = localStorage.getItem(`nomadic_trip_accents_${tripCode}`);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { light?: string; dark?: string };
      if (parsed?.light && parsed?.dark) {
        applyPair(parsed.light, parsed.dark);
        return true;
      }
    }

    const libRaw = localStorage.getItem('nomadic_library_trips');
    if (libRaw) {
      const parsedLib = JSON.parse(libRaw) as {
        state?: {
          libraryTrips?: Array<{
            tripCode?: string;
            meta?: { accentColor?: string; accentColorDark?: string };
          }>;
        };
      };
      const found = parsedLib?.state?.libraryTrips?.find((t) => t.tripCode === tripCode);
      const light = found?.meta?.accentColor;
      const dark = found?.meta?.accentColorDark || light;
      if (light && dark) {
        applyPair(light, dark);
        return true;
      }
    }
  } catch {
    // ignore storage parse errors
  }
  return false;
}

const initialReadingFontSize = applyReadingFontSizeSync(getInitialReadingFontSizeSync());

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'light',
      readingFontSize: initialReadingFontSize,
      libraryCode: null,
      tripCode: null,
      userName: null,
      userColor: null,
      userUid: null,
      linkedUids: [],
      userEmail: null,
      userPhotoUrl: null,
      userAvatarPreset: null,
      authProvider: null,
      emailVerified: null,
      isAnonymous: true,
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

        // Синхронизируем тему в профиль облака users/{uid}, если пользователь авторизован
        const uid = auth.currentUser?.uid;
        if (uid && !auth.currentUser?.isAnonymous) {
          setDoc(doc(db, 'users', uid), { theme, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        }
      },
      setReadingFontSize: (size) => {
        const normalized = applyReadingFontSizeSync(size);
        set({ readingFontSize: normalized });
        const uid = auth.currentUser?.uid;
        if (uid && !auth.currentUser?.isAnonymous) {
          setDoc(doc(db, 'users', uid), { readingFontSize: normalized, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        }
      },
      setLibraryCode: (code) => set({ libraryCode: code }),
      setTripCode: (code) => {
        if (code) {
          applyStoredTripAccentsSync(code);
        }
        set({ tripCode: code });
        // Синхронизируем последний открытый путеводитель в облако users/{uid}
        const uid = auth.currentUser?.uid;
        if (uid && !auth.currentUser?.isAnonymous) {
          setDoc(doc(db, 'users', uid), { lastActiveTripCode: code, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        }
      },
      setUserName: (name) => set({ userName: name }),
      setUserColor: (color) => set({ userColor: color }),
      setUserAvatarPreset: (preset) => set({ userAvatarPreset: preset }),
      setUserUid: (uid) => set({ userUid: uid }),
      setLinkedUids: (uids) =>
        set({
          linkedUids: Array.from(new Set(uids.filter((id): id is string => typeof id === 'string' && id.length > 0))),
        }),
      setAuthAccount: ({ uid, email = null, photoUrl = null, provider = null, isAnonymous = true, emailVerified }) =>
        set((state) => ({
          userUid: uid,
          linkedUids: uid
            ? Array.from(new Set([...(state.linkedUids || []), uid]))
            : state.linkedUids,
          userEmail: email,
          userPhotoUrl: photoUrl,
          authProvider: provider,
          isAnonymous,
          emailVerified: emailVerified === undefined ? state.emailVerified : emailVerified,
        })),
      setGlobalLocation: (loc) => set({ globalLocation: loc }),
      setAuthReady: (ready) => set({ isAuthReady: ready }),
      logout: () =>
        set({
          tripCode: null,
          userName: null,
          userColor: null,
          userUid: null,
          linkedUids: [],
          libraryCode: null,
        }),
      triggerGuideRefresh: () => set((state) => ({ guideRefreshTrigger: state.guideRefreshTrigger + 1 })),
      registerAuthor: (name, code) => registerAuthor(name, code),
    }),
    {
      name: 'travel-guide-storage',
      partialize: (state) => ({
        theme: state.theme,
        readingFontSize: state.readingFontSize,
        libraryCode: state.libraryCode,
        tripCode: state.tripCode,
        userName: state.userName,
        userColor: state.userColor,
        userUid: state.userUid,
        linkedUids: state.linkedUids,
        userEmail: state.userEmail,
        userPhotoUrl: state.userPhotoUrl,
        userAvatarPreset: state.userAvatarPreset,
        authProvider: state.authProvider,
        isAnonymous: state.isAnonymous,
        globalLocation: state.globalLocation,
      }), // Persist these fields across cold restarts
      onRehydrateStorage: () => (state) => {
        // Apply theme, reading font size, and active trip accent colors synchronously on initial load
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
          const savedSize = state.readingFontSize || getInitialReadingFontSizeSync();
          state.readingFontSize = applyReadingFontSizeSync(savedSize);
          if (state.tripCode) {
            applyStoredTripAccentsSync(state.tripCode);
          }
        } else {
          applyReadingFontSizeSync(getInitialReadingFontSizeSync());
        }
      }
    }
  )
);


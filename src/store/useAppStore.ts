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

export function applyThemeDomSync(theme: Theme): void {
  if (typeof document === 'undefined') return;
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
}

export interface RemoteAppSettingsPatch {
  theme?: Theme;
  readingFontSize?: string;
  lastActiveTripCode?: string | null;
  lastActiveTripUpdatedAt?: number;
  userName?: string | null;
  userColor?: string | null;
  userAvatarPreset?: string | null;
  userPhotoUrl?: string | null;
  linkedUids?: string[];
}

interface AppState {
  theme: Theme;
  readingFontSize: string;
  libraryCode: string | null;
  tripCode: string | null;
  lastActiveTripUpdatedAt: number;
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
  applyRemoteAppSettings: (patch: RemoteAppSettingsPatch) => void;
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

// Защита квот Firestore при регистрации авторов: запоминаем отпечаток (fingerprint) автора для каждой поездки,
// чтобы при переключении между поездками или перезагрузке страницы не дёргать setDoc и getDocs впустую,
// если имя, UID, цвет и аватар пользователя не менялись.
const registeredAuthorFingerprints = new Map<string, string>();

function buildAuthorFingerprint(
  tripCode: string,
  uid: string,
  allUids: string[],
  userName: string,
  color: string,
  photoUrl: string | null | undefined,
  avatarPreset: string | null | undefined
): string {
  const sortedUids = [...allUids].sort().join(',');
  return `${tripCode}|${uid}|${sortedUids}|${userName.trim()}|${color}|${photoUrl || ''}|${avatarPreset || ''}`;
}

function getSavedAuthorFingerprint(tripCode: string): string | null {
  const mem = registeredAuthorFingerprints.get(tripCode);
  if (mem) return mem;
  if (typeof window !== 'undefined') {
    try {
      return sessionStorage.getItem(`nomadic_author_fp_${tripCode}`);
    } catch {
      return null;
    }
  }
  return null;
}

function saveAuthorFingerprint(tripCode: string, fp: string): void {
  registeredAuthorFingerprints.set(tripCode, fp);
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(`nomadic_author_fp_${tripCode}`, fp);
    } catch {
      // ignore storage errors
    }
  }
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
  const fp = buildAuthorFingerprint(
    tripCode,
    uid,
    allUids,
    userName,
    color,
    state.userPhotoUrl,
    state.userAvatarPreset
  );

  const hasPendingRetry = typeof window !== 'undefined' && localStorage.getItem('authorLinkPending') === 'true';
  if (!hasPendingRetry && getSavedAuthorFingerprint(tripCode) === fp) {
    // Данные автора в этой поездке уже актуальны — не тратим запрос к Firestore
    return false;
  }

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
    saveAuthorFingerprint(tripCode, fp);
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
 * Пропускает поездки, где профиль автора не менялся с момента последней синхронизации.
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
  const hasPendingRetry = typeof window !== 'undefined' && localStorage.getItem('authorLinkPending') === 'true';
  const codesNeedingWrite = uniqueCodes.filter((tripCode) => {
    if (hasPendingRetry) return true;
    const fp = buildAuthorFingerprint(
      tripCode,
      uid,
      allUids,
      userName,
      color,
      state.userPhotoUrl,
      state.userAvatarPreset
    );
    return getSavedAuthorFingerprint(tripCode) !== fp;
  });

  if (codesNeedingWrite.length === 0) {
    return true;
  }

  const authorKey = userName.toLowerCase();
  try {
    let batch = writeBatch(db);
    let ops = 0;
    for (const tripCode of codesNeedingWrite) {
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
      if (ops >= 450) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();
    for (const tripCode of codesNeedingWrite) {
      const fp = buildAuthorFingerprint(
        tripCode,
        uid,
        allUids,
        userName,
        color,
        state.userPhotoUrl,
        state.userAvatarPreset
      );
      saveAuthorFingerprint(tripCode, fp);
    }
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

// ============================================================================
// Коалесцирующая защита облачных записей (Debounce 500мс) + BroadcastChannel
// ============================================================================
// Если пользователь быстро переключает размер шрифта, тему или поездки,
// изменения применяются в UI мгновенно (0мс), передаются между вкладками через BroadcastChannel (< 1мс),
// а в Firestore отправляются ОДНИМ объединённым запросом через 500мс тишины.
let pendingUserCloudPatch: Record<string, unknown> = {};
let pendingLibraryCloudPatch: Record<string, unknown> = {};
let cloudWriteTimer: ReturnType<typeof setTimeout> | null = null;
const CLOUD_WRITE_DEBOUNCE_MS = 500;

const syncBroadcastChannel: BroadcastChannel | null =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel('nomadic_realtime_sync_v1')
    : null;

export function broadcastSyncMessage(msg: {
  type: 'settings' | 'guide-updated';
  patch?: RemoteAppSettingsPatch;
  tripCode?: string;
  updatedAt?: number;
}): void {
  if (!syncBroadcastChannel) return;
  try {
    syncBroadcastChannel.postMessage(msg);
  } catch {
    // ignore channel errors
  }
}

function flushPendingCloudWrites(): void {
  if (cloudWriteTimer) {
    clearTimeout(cloudWriteTimer);
    cloudWriteTimer = null;
  }

  const userPatch = pendingUserCloudPatch;
  const libPatch = pendingLibraryCloudPatch;
  pendingUserCloudPatch = {};
  pendingLibraryCloudPatch = {};

  const now = Date.now();
  const uid = auth.currentUser?.uid;
  const isAnon = auth.currentUser?.isAnonymous ?? true;

  if (uid && !isAnon && Object.keys(userPatch).length > 0) {
    setDoc(doc(db, 'users', uid), { ...userPatch, updatedAt: now }, { merge: true }).catch(() => {});
  }

  const libCode = useAppStore.getState().libraryCode;
  if (libCode && Object.keys(libPatch).length > 0) {
    setDoc(doc(db, 'libraries', libCode), { ...libPatch, updatedAt: now }, { merge: true }).catch(() => {});
  }
}

function scheduleCloudSettingsSync(
  userFields: Record<string, unknown>,
  libraryFields?: Record<string, unknown>
): void {
  Object.assign(pendingUserCloudPatch, userFields);
  if (libraryFields) {
    Object.assign(pendingLibraryCloudPatch, libraryFields);
  }
  if (cloudWriteTimer) {
    clearTimeout(cloudWriteTimer);
  }
  cloudWriteTimer = setTimeout(flushPendingCloudWrites, CLOUD_WRITE_DEBOUNCE_MS);
}

if (typeof window !== 'undefined') {
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingCloudWrites();
    }
  });
  window.addEventListener('pagehide', flushPendingCloudWrites);
}

const initialReadingFontSize = applyReadingFontSizeSync(getInitialReadingFontSizeSync());

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      theme: 'light',
      readingFontSize: initialReadingFontSize,
      libraryCode: null,
      tripCode: null,
      lastActiveTripUpdatedAt: 0,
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
        const prev = get().theme;
        applyThemeDomSync(theme);
        if (prev === theme) return;
        set({ theme });
        broadcastSyncMessage({ type: 'settings', patch: { theme } });
        scheduleCloudSettingsSync({ theme }, { theme });
      },
      setReadingFontSize: (size) => {
        const normalized = applyReadingFontSizeSync(size);
        const prev = get().readingFontSize;
        if (prev === normalized) return;
        set({ readingFontSize: normalized });
        broadcastSyncMessage({ type: 'settings', patch: { readingFontSize: normalized } });
        scheduleCloudSettingsSync({ readingFontSize: normalized }, { readingFontSize: normalized });
      },
      setLibraryCode: (code) => set({ libraryCode: code }),
      setTripCode: (code) => {
        if (code) {
          applyStoredTripAccentsSync(code);
        }
        const prev = get().tripCode;
        const now = Date.now();
        if (prev === code) {
          set({ lastActiveTripUpdatedAt: now });
        } else {
          set({ tripCode: code, lastActiveTripUpdatedAt: now });
        }
        broadcastSyncMessage({
          type: 'settings',
          patch: { lastActiveTripCode: code, lastActiveTripUpdatedAt: now },
        });
        // Мгновенная запись открытого путеводителя в облако (без задержки),
        // чтобы при открытии приложения на втором устройстве (телефоне/ПК) сразу открывался актуальный гайд
        const uid = auth.currentUser?.uid;
        const isAnon = auth.currentUser?.isAnonymous ?? true;
        const tripPayload = {
          lastActiveTripCode: code,
          lastActiveTripUpdatedAt: now,
          updatedAt: now,
        };
        if (uid && !isAnon) {
          setDoc(doc(db, 'users', uid), tripPayload, { merge: true }).catch(() => {});
        }
        const libCode = get().libraryCode;
        if (libCode) {
          setDoc(doc(db, 'libraries', libCode), tripPayload, { merge: true }).catch(() => {});
        }
      },
      setUserName: (name) => {
        if (get().userName === name) return;
        set({ userName: name });
        broadcastSyncMessage({ type: 'settings', patch: { userName: name } });
      },
      setUserColor: (color) => {
        if (get().userColor === color) return;
        set({ userColor: color });
        broadcastSyncMessage({ type: 'settings', patch: { userColor: color } });
      },
      setUserAvatarPreset: (preset) => {
        if (get().userAvatarPreset === preset) return;
        set({ userAvatarPreset: preset });
        broadcastSyncMessage({ type: 'settings', patch: { userAvatarPreset: preset } });
      },
      setUserUid: (uid) => set({ userUid: uid }),
      setLinkedUids: (uids) => {
        const next = Array.from(new Set(uids.filter((id): id is string => typeof id === 'string' && id.length > 0)));
        const current = get().linkedUids || [];
        if (next.length === current.length && next.every((id) => current.includes(id))) {
          return;
        }
        set({ linkedUids: next });
      },
      applyRemoteAppSettings: (patch) => {
        const current = get();
        const updates: Partial<AppState> = {};

        if (patch.theme && (patch.theme === 'light' || patch.theme === 'dark') && patch.theme !== current.theme) {
          applyThemeDomSync(patch.theme);
          updates.theme = patch.theme;
        }
        if (patch.readingFontSize) {
          const normSize = normalizeReadingFontSize(patch.readingFontSize);
          if (normSize !== current.readingFontSize) {
            applyReadingFontSizeSync(normSize);
            updates.readingFontSize = normSize;
          }
        }
        if (patch.lastActiveTripCode !== undefined && patch.lastActiveTripCode) {
          const remoteTs = patch.lastActiveTripUpdatedAt || 0;
          const localTs = current.lastActiveTripUpdatedAt || 0;
          if (patch.lastActiveTripCode !== current.tripCode) {
            if (!current.tripCode || remoteTs > localTs || localTs === 0) {
              applyStoredTripAccentsSync(patch.lastActiveTripCode);
              updates.tripCode = patch.lastActiveTripCode;
              updates.lastActiveTripUpdatedAt = remoteTs || Date.now();
            }
          } else if (remoteTs > localTs) {
            updates.lastActiveTripUpdatedAt = remoteTs;
          }
        }
        if (patch.userName !== undefined && patch.userName && patch.userName !== current.userName) {
          updates.userName = patch.userName;
        }
        if (patch.userColor !== undefined && patch.userColor && patch.userColor !== current.userColor) {
          updates.userColor = patch.userColor;
        }
        if (patch.userAvatarPreset !== undefined && patch.userAvatarPreset && patch.userAvatarPreset !== current.userAvatarPreset) {
          updates.userAvatarPreset = patch.userAvatarPreset;
        }
        if (patch.userPhotoUrl !== undefined && patch.userPhotoUrl !== current.userPhotoUrl) {
          updates.userPhotoUrl = patch.userPhotoUrl;
        }
        if (patch.linkedUids && Array.isArray(patch.linkedUids)) {
          const merged = Array.from(
            new Set(
              [...(current.linkedUids || []), ...patch.linkedUids, ...(current.userUid ? [current.userUid] : [])].filter(
                (id): id is string => typeof id === 'string' && id.length > 0
              )
            )
          );
          if (merged.length !== (current.linkedUids || []).length || merged.some((id) => !(current.linkedUids || []).includes(id))) {
            updates.linkedUids = merged;
          }
        }

        if (Object.keys(updates).length > 0) {
          set(updates);
        }
      },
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
          lastActiveTripUpdatedAt: 0,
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
        lastActiveTripUpdatedAt: state.lastActiveTripUpdatedAt,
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
          applyThemeDomSync(state.theme);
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

if (syncBroadcastChannel) {
  syncBroadcastChannel.onmessage = (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'settings' && data.patch) {
      useAppStore.getState().applyRemoteAppSettings(data.patch);
    } else if (data.type === 'guide-updated' && data.tripCode) {
      if (useAppStore.getState().tripCode === data.tripCode) {
        useAppStore.getState().triggerGuideRefresh();
      }
    }
  };
}



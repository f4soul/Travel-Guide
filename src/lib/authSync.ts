import { doc, getDoc, setDoc, collection, getDocs, writeBatch, arrayUnion } from 'firebase/firestore';
import {
  auth,
  db,
  signInAnonymously,
  GoogleAuthProvider,
  EmailAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  linkWithCredential,
  sendPasswordResetEmail,
  sendEmailVerification,
  applyActionCode,
  updateProfile,
  firebaseSignOut,
  type User,
} from './firebase';
import { useAppStore, registerAuthorsInTrips } from '../store/useAppStore';
import { useLibraryStore, isDeletedTripCode, isTripOwnerByMeta, type TripMeta } from '../store/useLibraryStore';
import { generateSecureCode } from './security';
import {
  getDeterministicAvatarPreset,
  normalizeAvatarPreset,
} from '../components/common/TravelerAvatar';
import {
  deriveNameFromAuth,
  sanitizeDisplayName,
  validateTravelerName,
} from './nameGuard';

const AUTHOR_COLORS = [
  '#f87171',
  '#fb923c',
  '#fbbf24',
  '#a3e635',
  '#4ade80',
  '#2dd4bf',
  '#38bdf8',
  '#818cf8',
  '#a78bfa',
  '#e879f9',
  '#f472b6',
];

export interface CloudUserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  avatarPreset?: string | null;
  providerId: string | null;
  libraryCode: string;
  userName: string;
  userColor: string;
  theme?: 'light' | 'dark';
  readingFontSize?: string;
  lastActiveTripCode?: string | null;
  lastActiveTripUpdatedAt?: number;
  updatedAt: number;
  createdAt?: number;
}

export function detectPrimaryProvider(user: User | null): string | null {
  if (!user || user.isAnonymous) return null;
  const providers = user.providerData || [];
  for (const p of providers) {
    if (p.providerId === 'google.com') return 'google';
    if (p.providerId === 'password') return 'email';
  }
  return providers[0]?.providerId || 'email';
}

/**
 * Извлекает аватар пользователя из корневого профиля Firebase User
 * или из привязанных OAuth-провайдеров (Google).
 * При linkWithPopup(anonymousUser, provider) Firebase сохраняет photoURL внутри providerData[],
 * оставляя корневой user.photoURL пустым.
 */
export function resolveUserPhotoUrl(user: User | null): string | null {
  if (!user || user.isAnonymous) return null;
  if (user.photoURL && user.photoURL.trim()) {
    return user.photoURL.trim();
  }
  for (const p of user.providerData || []) {
    if (p?.photoURL && p.photoURL.trim()) {
      return p.photoURL.trim();
    }
  }
  return null;
}

/**
 * Извлекает email пользователя из корневого профиля или из providerData[].
 */
export function resolveUserEmail(user: User | null): string | null {
  if (!user || user.isAnonymous) return null;
  if (user.email && user.email.trim()) {
    return user.email.trim();
  }
  for (const p of user.providerData || []) {
    if (p?.email && p.email.trim()) {
      return p.email.trim();
    }
  }
  return null;
}

/**
 * Извлекает отображаемое имя пользователя из корневого профиля или из providerData[].
 */
export function resolveUserDisplayName(user: User | null): string | null {
  if (!user || user.isAnonymous) return null;
  if (user.displayName && user.displayName.trim()) {
    return user.displayName.trim();
  }
  for (const p of user.providerData || []) {
    if (p?.displayName && p.displayName.trim()) {
      return p.displayName.trim();
    }
  }
  return null;
}

export function getFriendlyAuthErrorMessage(
  err: any,
  _providerContext?: 'google' | 'email'
): string {
  const code = err?.code || '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Указан некорректный адрес электронной почты.';
    case 'auth/user-disabled':
      return 'Этот аккаунт был отключён администратором.';
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Неверный email или пароль. Проверьте данные или зарегистрируйтесь.';
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use':
      return 'Этот email уже зарегистрирован. Переключитесь на вкладку «Вход».';
    case 'auth/weak-password':
      return 'Пароль слишком простой — используйте минимум 6 символов.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Окно авторизации было закрыто до завершения входа.';
    case 'auth/popup-blocked':
      return 'Браузер заблокировал всплывающее окно входа. Разрешите всплывающие окна для этого сайта.';
    case 'auth/operation-not-allowed':
      return 'Этот способ входа ещё не включён в Firebase Console (Authentication → Sign-in method).';
    case 'auth/unauthorized-domain':
      return 'Текущий домен ещё не добавлен в список разрешённых (Authentication → Settings → Authorized domains).';
    case 'auth/too-many-requests':
      return 'Слишком много попыток. Подождите пару минут и попробуйте снова.';
    case 'auth/network-request-failed':
      return 'Ошибка сети. Проверьте подключение к интернету.';
    case 'auth/argument-error':
      return 'Ошибка параметров авторизации. Пожалуйста, попробуйте войти снова.';
    default: {
      const msg = (err?.message || '').toLowerCase();
      if (msg.includes('database is closing') || msg.includes('closing/hidden')) {
        return 'Браузер временно заблокировал сессию при переключении окна. Пожалуйста, нажмите «Продолжить с Google» ещё раз.';
      }
      return err?.message || 'Не удалось выполнить вход. Попробуйте ещё раз.';
    }
  }
}

/** Флаг одноразового бэкфилла до-Wave-2 заметок (на связку uid + tripCode + authorKey). */
const AUTHOR_NOTES_BACKFILL_PREFIX = 'author_notes_backfill_v3_';

/** Проверяет (одноразово на uid + поездку + имя), нужно ли перепривязать старые заметки автора на текущий uid. */
function shouldBackfillTripNotes(uid: string, tripCode: string, authorKey: string): boolean {
  if (!uid || !tripCode || !authorKey) return false;
  try {
    return localStorage.getItem(`${AUTHOR_NOTES_BACKFILL_PREFIX}${uid}_${tripCode}_${authorKey}`) !== '1';
  } catch {
    return false;
  }
}

function markTripNotesBackfilled(uid: string, tripCode: string, authorKey: string): void {
  if (!uid || !tripCode || !authorKey) return;
  try {
    localStorage.setItem(`${AUTHOR_NOTES_BACKFILL_PREFIX}${uid}_${tripCode}_${authorKey}`, '1');
  } catch {
    // Флаг не сохранится — бэкфилл просто повторится при следующем входе (не критично)
  }
}

/**
 * Обновляет существующие заметки пользователя во всех поездках библиотеки.
 *
 * Контракт владения (P1.1, анти-угон авторства):
 *  1. Сопоставление — ТОЛЬКО по authorId (uid текущий или previousUid гостя до апгрейда).
 *     Имя используется исключительно для отображения и не даёт прав владения.
 *  2. Заметки гостя (authorId = previousUid) перепривязываются на новый uid,
 *     чтобы владение продолжило работать по uid после апгрейда аккаунта.
 *  3. Одноразовый бэкфилл до-Wave-2 заметок (`!data.uidLocked`) и закладок по `authorKey`
 *     выполняется один раз для каждого автора в каждой поездке и ставит `uidLocked: true`,
 *     после чего заметка навсегда закрепляется за `uid` автора и защищена от коллизий имён.
 *
 * Квоты Firestore (P1.2): правки одной поездки собираются в writeBatch
 * (один коммит до 450 операций) вместо последовательных updateDoc на каждую заметку.
 */
export async function syncAuthorNotesAcrossTrips(params: {
  uid: string;
  previousUid?: string | null;
  linkedUids?: string[];
  rebindAuthorIdToUid?: boolean;
  userName: string;
  previousUserName?: string | null;
  photoUrl: string | null;
  avatarPreset: string | null;
  tripCodes: string[];
}): Promise<void> {
  const {
    uid,
    previousUid,
    linkedUids = [],
    rebindAuthorIdToUid = false,
    userName,
    previousUserName,
    photoUrl,
    avatarPreset,
    tripCodes,
  } = params;
  const uniqueCodes = Array.from(new Set(tripCodes.filter(Boolean)));
  if (uniqueCodes.length === 0) return;

  const matchedUids = new Set(
    [uid, previousUid, ...linkedUids].filter((id): id is string => typeof id === 'string' && id.length > 0)
  );
  const targetKey = userName.trim().toLowerCase();
  const prevKey = previousUserName ? previousUserName.trim().toLowerCase() : '';

  for (const code of uniqueCodes) {
    const backfillTrip = shouldBackfillTripNotes(uid, code, targetKey);
    try {
      const notesSnap = await getDocs(collection(db, 'trips', code, 'notes'));

      let batch = writeBatch(db);
      let ops = 0;

      const commitBatch = async () => {
        if (ops > 0) {
          await batch.commit().catch(() => {});
          batch = writeBatch(db);
          ops = 0;
        }
      };

      for (const noteDoc of notesSnap.docs) {
        const data = noteDoc.data();
        const noteAuthorId = typeof data.authorId === 'string' ? data.authorId : '';
        const noteKey = (data.authorKey || data.authorName || '').trim().toLowerCase();
        const isUidLocked = data.uidLocked === true;

        // 1. Точное сопоставление по uid: свои заметки + связанные гостевые устройства (linkedUids) + previousUid
        if (noteAuthorId && matchedUids.has(noteAuthorId)) {
          const nextAuthorId = rebindAuthorIdToUid ? uid : noteAuthorId;
          const needsUpdate =
            noteAuthorId !== nextAuthorId ||
            !isUidLocked ||
            data.authorPhotoUrl !== photoUrl ||
            data.authorAvatarPreset !== avatarPreset ||
            data.authorName !== userName ||
            data.authorKey !== targetKey;

          if (needsUpdate) {
            batch.update(noteDoc.ref, {
              authorId: nextAuthorId,
              uidLocked: true,
              authorName: userName,
              authorKey: targetKey,
              authorPhotoUrl: photoUrl || null,
              authorAvatarPreset: avatarPreset || null,
            });
            ops++;
            if (ops >= 450) await commitBatch();
          }
          continue;
        }

        // 2. До-Wave-2 заметки автора (!isUidLocked): одноразовая перепривязка по authorKey с установкой uidLocked: true
        if (!isUidLocked && backfillTrip && ((targetKey && noteKey === targetKey) || (prevKey && noteKey === prevKey))) {
          batch.update(noteDoc.ref, {
            authorId: uid,
            uidLocked: true,
            authorName: userName,
            authorKey: targetKey,
            authorPhotoUrl: photoUrl || null,
            authorAvatarPreset: avatarPreset || null,
          });
          ops++;
          if (ops >= 450) await commitBatch();
        }
      }

      // 3. Синхронизация и одноразовая перепривязка закладок автора в этой поездке
      const bookmarksSnap = await getDocs(collection(db, 'trips', code, 'bookmarks'));
      for (const bmDoc of bookmarksSnap.docs) {
        const bData = bmDoc.data();
        const bAuthorId = typeof bData.authorId === 'string' ? bData.authorId : '';
        const bKey = (bData.authorKey || bData.authorName || '').trim().toLowerCase();
        const bLocked = bData.uidLocked === true;
        const isLegacyBookmarkWithoutAvatar =
          !('authorAvatarPreset' in bData) && !('authorPhotoUrl' in bData);

        // 3a. Точное сопоставление по uid (свои закладки + связанные гостевые устройства)
        if (bAuthorId && matchedUids.has(bAuthorId)) {
          const nextBmAuthorId = rebindAuthorIdToUid ? uid : bAuthorId;
          const needsBmUpdate =
            bAuthorId !== nextBmAuthorId ||
            !bLocked ||
            bData.authorPhotoUrl !== (photoUrl || null) ||
            bData.authorAvatarPreset !== (avatarPreset || null) ||
            bData.authorName !== userName ||
            bData.authorKey !== targetKey;

          if (needsBmUpdate) {
            batch.update(bmDoc.ref, {
              authorId: nextBmAuthorId,
              uidLocked: true,
              authorName: userName,
              authorKey: targetKey,
              authorPhotoUrl: photoUrl || null,
              authorAvatarPreset: avatarPreset || null,
            });
            ops++;
            if (ops >= 450) await commitBatch();
          }
          continue;
        }

        // 3b. Старые закладки автора (до появления синхронизации аватаров закладок): одноразовый бэкфилл по authorKey
        if (
          (!bLocked || isLegacyBookmarkWithoutAvatar) &&
          backfillTrip &&
          ((targetKey && bKey === targetKey) || (prevKey && bKey === prevKey))
        ) {
          batch.update(bmDoc.ref, {
            authorId: uid,
            uidLocked: true,
            authorName: userName,
            authorKey: targetKey,
            authorPhotoUrl: photoUrl || null,
            authorAvatarPreset: avatarPreset || null,
          });
          ops++;
          if (ops >= 450) await commitBatch();
        }
      }

      await commitBatch();
      if (backfillTrip) {
        markTripNotesBackfilled(uid, code, targetKey);
      }
    } catch {
      // Игнорируем фоновые ошибки прав/сети для чужих поездок
    }
  }
}

/**
 * Связывает анонимный (или текущий) UID устройства с 6-значным кодом библиотеки `libraries/{libraryCode}`:
 *  1. Объединяет текущий UID со списком `linkedUids` в документе библиотеки;
 *  2. Прописывает все `linkedUids` в `trips/{tripCode}/authors/{authorKey}.uids` для всех поездок библиотеки;
 *  3. Обновляет `ownerUids` в `trips/{tripCode}/meta/info` для поездок, созданных этим пользователем;
 *  4. Синхронизирует заметки и закладки без перезаписи authorId между активными гостевыми устройствами.
 */
export async function linkGuestLibraryAndUids(
  libraryCode: string,
  userNameOverride?: string | null,
  onProgress?: (text: string) => void
): Promise<{ linkedUids: string[]; tripCodes: string[] }> {
  const cleanCode = libraryCode.trim().toUpperCase();
  const store = useAppStore.getState();

  let currentUid = auth.currentUser?.uid || store.userUid;
  if (!currentUid) {
    try {
      const cred = await signInAnonymously(auth);
      currentUid = cred.user.uid;
      store.setUserUid(currentUid);
    } catch (e) {
      console.warn('Anonymous auth initialization failed in linkGuestLibraryAndUids:', e);
    }
  }

  const libRef = doc(db, 'libraries', cleanCode);
  const [libSnap, tripsSnap] = await Promise.all([
    getDoc(libRef),
    getDocs(collection(db, 'libraries', cleanCode, 'trips')),
  ]);

  const libData = libSnap.exists() ? libSnap.data() : {};
  const existingLinked = Array.isArray(libData?.linkedUids) ? (libData.linkedUids as string[]) : [];
  const existingOwnerUid = typeof libData?.ownerUid === 'string' ? libData.ownerUid : null;

  const mergedUids = Array.from(
    new Set(
      [
        ...(store.linkedUids || []),
        ...existingLinked,
        ...(existingOwnerUid ? [existingOwnerUid] : []),
        ...(currentUid ? [currentUid] : []),
      ].filter((id): id is string => typeof id === 'string' && id.length > 0)
    )
  );

  const effectiveName = (
    userNameOverride?.trim() ||
    store.userName?.trim() ||
    (typeof libData?.ownerName === 'string' ? libData.ownerName.trim() : '') ||
    'Путешественник'
  );

  const effectiveColor =
    store.userColor ||
    (typeof libData?.userColor === 'string' ? libData.userColor : null) ||
    AUTHOR_COLORS[Math.floor(Math.random() * AUTHOR_COLORS.length)];

  const effectivePreset =
    store.userAvatarPreset ||
    (typeof libData?.avatarPreset === 'string' ? libData.avatarPreset : null);

  await setDoc(
    libRef,
    {
      ownerUid: existingOwnerUid || currentUid || null,
      linkedUids: arrayUnion(...mergedUids),
      ownerName: effectiveName,
      userColor: effectiveColor,
      ...(effectivePreset ? { avatarPreset: effectivePreset } : {}),
      updatedAt: Date.now(),
      ...(libSnap.exists() ? {} : { createdAt: Date.now() }),
    },
    { merge: true }
  );

  store.setLibraryCode(cleanCode);
  store.setUserName(effectiveName);
  store.setUserColor(effectiveColor);
  if (effectivePreset && !store.userAvatarPreset) {
    store.setUserAvatarPreset(effectivePreset);
  }
  store.setLinkedUids(mergedUids);

  const tripCodes = tripsSnap.docs
    .map((d) => d.id)
    .filter((id) => !isDeletedTripCode(id));

  if (tripCodes.length > 0 && currentUid) {
    onProgress?.(`Синхронизируем права и заметки (${tripCodes.length})...`);
    await registerAuthorsInTrips(effectiveName, tripCodes, mergedUids);

    // Для поездок, где пользователь является создателем, добавляем все связанные UID в ownerUids
    try {
      let ownerBatch = writeBatch(db);
      let ownerOps = 0;
      for (const tDoc of tripsSnap.docs) {
        if (isDeletedTripCode(tDoc.id)) continue;
        const tData = tDoc.data();
        const meta = (tData?.meta || {}) as TripMeta;
        if (isTripOwnerByMeta(meta, currentUid, mergedUids, effectiveName)) {
          ownerBatch.set(
            doc(db, 'trips', tDoc.id, 'meta', 'info'),
            { ownerUids: arrayUnion(...mergedUids) },
            { merge: true }
          );
          ownerBatch.set(
            doc(db, 'libraries', cleanCode, 'trips', tDoc.id),
            {
              meta: {
                ...meta,
                ownerUids: Array.from(new Set([...(meta.ownerUids || []), ...mergedUids])),
              },
            },
            { merge: true }
          );
          ownerOps += 2;
          if (ownerOps >= 440) {
            await ownerBatch.commit();
            ownerBatch = writeBatch(db);
            ownerOps = 0;
          }
        }
      }
      if (ownerOps > 0) {
        await ownerBatch.commit();
      }
    } catch (e) {
      console.warn('Could not sync ownerUids across library trips:', e);
    }

    syncAuthorNotesAcrossTrips({
      uid: currentUid,
      linkedUids: mergedUids,
      rebindAuthorIdToUid: false,
      userName: effectiveName,
      photoUrl: store.userPhotoUrl,
      avatarPreset: effectivePreset,
      tripCodes,
    }).catch(() => {});
  }

  useLibraryStore.getState().subscribeToLibrary(cleanCode);
  return { linkedUids: mergedUids, tripCodes };
}

let inFlightSyncPromise: Promise<CloudUserProfile | null> | null = null;
let inFlightSyncUid: string | null = null;

export async function syncUserAccountAndLibrary(
  user: User,
  options?: {
    preferredName?: string | null;
    previousUid?: string | null;
    previousLinkedUids?: string[];
    previousLibraryCode?: string | null;
    previousUserName?: string | null;
    previousUserColor?: string | null;
  }
): Promise<CloudUserProfile | null> {
  if (inFlightSyncPromise && inFlightSyncUid === user.uid) {
    return inFlightSyncPromise;
  }

  inFlightSyncUid = user.uid;
  inFlightSyncPromise = doSyncUserAccountAndLibrary(user, options).finally(() => {
    inFlightSyncPromise = null;
    inFlightSyncUid = null;
  });

  return inFlightSyncPromise;
}

async function doSyncUserAccountAndLibrary(
  user: User,
  options?: {
    preferredName?: string | null;
    previousUid?: string | null;
    previousLinkedUids?: string[];
    previousLibraryCode?: string | null;
    previousUserName?: string | null;
    previousUserColor?: string | null;
  }
): Promise<CloudUserProfile | null> {
  const store = useAppStore.getState();
  const provider = detectPrimaryProvider(user);
  const initialEmail = resolveUserEmail(user);
  const initialPhotoUrl = resolveUserPhotoUrl(user);
  const providerDisplayName = resolveUserDisplayName(user);

  store.setAuthAccount({
    uid: user.uid,
    email: initialEmail,
    photoUrl: initialPhotoUrl,
    provider,
    isAnonymous: user.isAnonymous,
    emailVerified: user.isAnonymous ? null : user.emailVerified,
  });

  if (user.isAnonymous) {
    return null;
  }

  // Если при линковке анонимного аккаунта с Google корневой photoURL остался пустым,
  // синхронизируем его в профиль Firebase Auth
  if (initialPhotoUrl && !user.photoURL) {
    updateProfile(user, { photoURL: initialPhotoUrl }).catch(() => {});
  }

  try {
    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);
    const cloudProfile = userSnap.exists() ? (userSnap.data() as Partial<CloudUserProfile>) : null;

    const localLibCode = options?.previousLibraryCode ?? store.libraryCode;
    const localName = options?.preferredName || options?.previousUserName || store.userName;
    const localColor = options?.previousUserColor || store.userColor;

    // 1. Определяем целевую библиотеку:
    // Если у пользователя в облачном профиле уже есть библиотека, она является канонической
    // и НИКОГДА не заменяется случайными локальными кодами.
    const targetLibraryCode = cloudProfile?.libraryCode || localLibCode || generateSecureCode(6);

    // 2. Определяем безопасное имя пользователя, аватар, пресет, email и цвет
    const finalEmail = initialEmail || cloudProfile?.email || null;
    const finalPhotoUrl = initialPhotoUrl || cloudProfile?.photoURL || null;

    const authDerivedName = deriveNameFromAuth(providerDisplayName, finalEmail, 'Путешественник');
    const candidateName =
      options?.preferredName?.trim() ||
      cloudProfile?.userName?.trim() ||
      providerDisplayName?.trim() ||
      localName?.trim() ||
      authDerivedName;

    const finalUserName = sanitizeDisplayName(candidateName, authDerivedName);

    const finalUserColor =
      cloudProfile?.userColor ||
      localColor ||
      AUTHOR_COLORS[Math.floor(Math.random() * AUTHOR_COLORS.length)];

    const storedPreset = cloudProfile?.avatarPreset || store.userAvatarPreset;
    const finalAvatarPreset = storedPreset
      ? normalizeAvatarPreset(storedPreset, user.uid)
      : finalPhotoUrl
        ? 'photo'
        : getDeterministicAvatarPreset(user.uid);

    // 3. Если у пользователя была локальная гостевая библиотека, отличная от облачной,
    //    переносим все поездки из локальной библиотеки в целевую облачную
    if (localLibCode && localLibCode !== targetLibraryCode) {
      try {
        const localTripsSnap = await getDocs(collection(db, 'libraries', localLibCode, 'trips'));
        const pendingTrips = localTripsSnap.docs.filter((tripDoc) => !isDeletedTripCode(tripDoc.id));
        if (pendingTrips.length > 0) {
          // Перенос одним пакетом (P1.2): один коммит вместо setDoc на каждую поездку
          let mergeBatch = writeBatch(db);
          let mergeOps = 0;
          for (const tripDoc of pendingTrips) {
            const code = tripDoc.id;
            const data = tripDoc.data();
            mergeBatch.set(
              doc(db, 'libraries', targetLibraryCode, 'trips', code),
              {
                ...data,
                tripCode: code,
                addedAt: data.addedAt || Date.now(),
              },
              { merge: true }
            );
            mergeOps++;
            if (mergeOps >= 450) {
              await mergeBatch.commit();
              mergeBatch = writeBatch(db);
              mergeOps = 0;
            }
          }
          if (mergeOps > 0) await mergeBatch.commit();
        }
      } catch (mergeErr) {
        console.warn('Could not merge local library trips into cloud library:', mergeErr);
      }
    }

    // 4. Гарантируем, что документ целевой библиотеки существует и привязан к аккаунту
    const allAccountUids = Array.from(
      new Set(
        [
          user.uid,
          ...(options?.previousUid ? [options.previousUid] : []),
          ...(options?.previousLinkedUids || []),
          ...(store.linkedUids || []),
        ].filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    const cloudTripTs = cloudProfile?.lastActiveTripUpdatedAt || cloudProfile?.updatedAt || 0;
    const localTripTs = store.lastActiveTripUpdatedAt || 0;
    const cloudActiveTrip =
      cloudProfile?.lastActiveTripCode && !isDeletedTripCode(cloudProfile.lastActiveTripCode)
        ? cloudProfile.lastActiveTripCode
        : null;

    // Если в облачном профиле открыт другой путеводитель и его метка времени свежее локальной
    // (или на текущем устройстве метка времени ещё 0), переключаемся на путеводитель из облака.
    const shouldAdoptCloudTrip =
      Boolean(cloudActiveTrip) &&
      (!store.tripCode || cloudTripTs > localTripTs || (localTripTs === 0 && cloudActiveTrip !== store.tripCode));

    const finalActiveTripCode = shouldAdoptCloudTrip
      ? cloudActiveTrip
      : (store.tripCode || cloudActiveTrip || null);
    const finalActiveTripUpdatedAt = shouldAdoptCloudTrip
      ? (cloudTripTs || Date.now())
      : (localTripTs || cloudTripTs || (finalActiveTripCode ? Date.now() : 0));

    await setDoc(
      doc(db, 'libraries', targetLibraryCode),
      {
        ownerUid: user.uid,
        linkedUids: arrayUnion(...allAccountUids),
        ownerName: finalUserName,
        userColor: finalUserColor,
        avatarPreset: finalAvatarPreset,
        ...(finalActiveTripCode
          ? {
              lastActiveTripCode: finalActiveTripCode,
              lastActiveTripUpdatedAt: finalActiveTripUpdatedAt,
            }
          : {}),
        updatedAt: Date.now(),
        ...(cloudProfile?.libraryCode ? {} : { createdAt: Date.now() }),
      },
      { merge: true }
    );

    // 5. Сохраняем профиль пользователя в `users/{uid}`
    const finalTheme = cloudProfile?.theme || store.theme || 'light';
    const finalReadingFontSize = cloudProfile?.readingFontSize || store.readingFontSize || '17px';

    const profilePayload: CloudUserProfile = {
      uid: user.uid,
      email: finalEmail,
      displayName: providerDisplayName || finalUserName,
      photoURL: finalPhotoUrl,
      avatarPreset: finalAvatarPreset,
      providerId: provider,
      libraryCode: targetLibraryCode,
      userName: finalUserName,
      userColor: finalUserColor,
      theme: finalTheme,
      readingFontSize: finalReadingFontSize,
      lastActiveTripCode: finalActiveTripCode,
      lastActiveTripUpdatedAt: finalActiveTripUpdatedAt,
      updatedAt: Date.now(),
      ...(cloudProfile?.createdAt ? { createdAt: cloudProfile.createdAt } : { createdAt: Date.now() }),
    };

    await setDoc(userRef, profilePayload, { merge: true });

    // 6. Обновляем локальный стор
    store.setAuthAccount({
      uid: user.uid,
      email: finalEmail,
      photoUrl: finalPhotoUrl,
      provider,
      isAnonymous: false,
      emailVerified: user.emailVerified,
    });
    store.setLinkedUids(allAccountUids);
    store.setLibraryCode(targetLibraryCode);
    store.setUserName(finalUserName);
    store.setUserColor(finalUserColor);
    store.setUserAvatarPreset(finalAvatarPreset);

    // Восстанавливаем сохранённую тему, размер шрифта и открытый путеводитель из облака
    store.applyRemoteAppSettings({
      ...(cloudProfile?.theme ? { theme: cloudProfile.theme } : {}),
      ...(cloudProfile?.readingFontSize ? { readingFontSize: cloudProfile.readingFontSize } : {}),
      ...(finalActiveTripCode
        ? {
            lastActiveTripCode: finalActiveTripCode,
            lastActiveTripUpdatedAt: finalActiveTripUpdatedAt,
          }
        : {}),
    });

    try {
      localStorage.setItem('guide_welcome_seen', 'true');
    } catch {}

    // 7. Привязываем текущий UID и аватар к автору во всех поездках библиотеки + обогащаем заметки
    try {
      const tripsSnap = await getDocs(collection(db, 'libraries', targetLibraryCode, 'trips'));
      const tripCodes: string[] = tripsSnap.docs.map((tripDoc) => tripDoc.id);
      if (store.tripCode && !tripCodes.includes(store.tripCode)) {
        tripCodes.push(store.tripCode);
      }
      // Пакетная регистрация автора (P1.2): один коммит на все поездки библиотеки
      await registerAuthorsInTrips(finalUserName, tripCodes, allAccountUids);
      // В фоне обновляем существующие заметки пользователя в этих поездках
      syncAuthorNotesAcrossTrips({
        uid: user.uid,
        previousUid: options?.previousUid,
        linkedUids: allAccountUids,
        rebindAuthorIdToUid: true,
        userName: finalUserName,
        previousUserName: localName,
        photoUrl: finalPhotoUrl,
        avatarPreset: finalAvatarPreset,
        tripCodes,
      }).catch(() => {});
    } catch (authorErr) {
      console.warn('Could not register author across library trips:', authorErr);
    }

    // Перезапускаем подписку библиотеки на целевой код
    useLibraryStore.getState().subscribeToLibrary(targetLibraryCode);

    return profilePayload;
  } catch (err) {
    console.warn('syncUserAccountAndLibrary error:', err);
    return null;
  }
}

export async function signInWithGoogleAccount(): Promise<CloudUserProfile | null> {
  const provider = new GoogleAuthProvider();

  const store = useAppStore.getState();
  const prevSnapshot = {
    previousUid: auth.currentUser?.uid || store.userUid,
    previousLinkedUids: store.linkedUids,
    previousLibraryCode: store.libraryCode,
    previousUserName: store.userName,
    previousUserColor: store.userColor,
  };

  // Используем прямой signInWithPopup (ровно 1 окно входа без двойного вызова linkWithPopup -> signInWithPopup),
  // так как syncUserAccountAndLibrary сам переносит все гостевые поездки и заметки из prevSnapshot в аккаунт Google.
  try {
    const cred = await signInWithPopup(auth, provider);
    return await syncUserAccountAndLibrary(cred.user, prevSnapshot);
  } catch (err: any) {
    const msg = (err?.message || '').toLowerCase();
    // Обработка особенности WebKit (Safari на iPadOS / iOS), когда при открытии всплывающего окна
    // фоновая вкладка временно усыпляет соединение IndexedDB («Database is closing/hidden»).
    if (msg.includes('database is closing') || msg.includes('closing/hidden')) {
      // 1. Проверяем, не успел ли Firebase Auth уже авторизовать пользователя
      if (auth.currentUser && !auth.currentUser.isAnonymous) {
        return await syncUserAccountAndLibrary(auth.currentUser, prevSnapshot);
      }
      // 2. Ждём возврата фокуса вкладки и пробуем ещё раз
      await new Promise((resolve) => setTimeout(resolve, 450));
      if (auth.currentUser && !auth.currentUser.isAnonymous) {
        return await syncUserAccountAndLibrary(auth.currentUser, prevSnapshot);
      }
      const retryCred = await signInWithPopup(auth, provider);
      return await syncUserAccountAndLibrary(retryCred.user, prevSnapshot);
    }
    throw err;
  }
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<CloudUserProfile | null> {
  const cleanEmail = email.trim();
  const store = useAppStore.getState();
  const prevSnapshot = {
    previousUid: auth.currentUser?.uid || store.userUid,
    previousLinkedUids: store.linkedUids,
    previousLibraryCode: store.libraryCode,
    previousUserName: store.userName,
    previousUserColor: store.userColor,
  };

  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return syncUserAccountAndLibrary(cred.user, prevSnapshot);
}

export async function signUpWithEmailAccount(
  email: string,
  password: string,
  name: string
): Promise<{ profile: CloudUserProfile | null }> {
  const cleanEmail = email.trim();
  const cleanName = deriveNameFromAuth(name, cleanEmail, 'Путешественник');
  const store = useAppStore.getState();
  const prevSnapshot = {
    preferredName: cleanName,
    previousUid: auth.currentUser?.uid || store.userUid,
    previousLinkedUids: store.linkedUids,
    previousLibraryCode: store.libraryCode,
    previousUserName: cleanName || store.userName,
    previousUserColor: store.userColor,
  };

  let user: User;
  if (auth.currentUser && auth.currentUser.isAnonymous) {
    try {
      const credential = EmailAuthProvider.credential(cleanEmail, password);
      const linked = await linkWithCredential(auth.currentUser, credential);
      user = linked.user;
    } catch (err: any) {
      if (err?.code === 'auth/provider-already-linked') {
        const created = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        user = created.user;
      } else {
        throw err;
      }
    }
  } else {
    const created = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    user = created.user;
  }

  if (cleanName) {
    try {
      await updateProfile(user, { displayName: cleanName });
    } catch {}
  }

  const profile = await syncUserAccountAndLibrary(user, prevSnapshot);
  return { profile };
}

export async function resetAccountPassword(email: string): Promise<void> {
  const cleanEmail = email.trim();
  await sendPasswordResetEmail(auth, cleanEmail, {
    url: window.location.origin,
  });
}

/* ================== Email-верификация ================== */

const VERIFICATION_COOLDOWN_MS = 60_000;
const VERIFICATION_COOLDOWN_KEY = 'email_verification_cooldown_until';

/** Остаток cooldown-а повторной отправки письма подтверждения (мс; 0 — можно отправлять). */
export function getVerificationCooldownRemaining(): number {
  try {
    const until = Number(localStorage.getItem(VERIFICATION_COOLDOWN_KEY) || '0');
    return Number.isFinite(until) ? Math.max(0, until - Date.now()) : 0;
  } catch {
    return 0;
  }
}

function markVerificationEmailSent(): void {
  try {
    localStorage.setItem(
      VERIFICATION_COOLDOWN_KEY,
      String(Date.now() + VERIFICATION_COOLDOWN_MS)
    );
  } catch {
    // localStorage недоступен — отправка просто не получит cooldown
  }
}

/**
 * Отправляет письмо подтверждения email на текущий аккаунт.
 * Срабатывает только для неанонимного email-провайдера с неподтверждённым адресом
 * и вне cooldown-а (60с — защита от спама и квот Firebase).
 * Возвращает true, если письмо реально отправлено.
 */
export async function sendVerificationEmail(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return false;
  if (user.emailVerified) return false;
  if (detectPrimaryProvider(user) !== 'email') return false;
  if (getVerificationCooldownRemaining() > 0) return false;

  await sendEmailVerification(user, { url: window.location.origin });
  markVerificationEmailSent();
  return true;
}

/**
 * Не выбрасывает исключений: безопасная обёртка для фоновых вызовов после регистрации.
 */
export async function sendVerificationEmailSafe(): Promise<boolean> {
  try {
    return await sendVerificationEmail();
  } catch (err: any) {
    // auth/too-many-requests — пользователь уже получал письмо недавно
    console.warn('sendVerificationEmail failed:', err?.code || err);
    return false;
  }
}

/**
 * Применяет oobCode из ссылки подтверждения (?mode=verifyEmail&oobCode=...) и
 * обновляет статус emailVerified в сторе. Возвращает true при успехе.
 */
export async function applyEmailVerificationCode(oobCode: string): Promise<boolean> {
  try {
    await applyActionCode(auth, oobCode);
    const user = auth.currentUser;
    if (user) {
      await user.reload();
      const fresh = auth.currentUser;
      if (fresh) {
        useAppStore.getState().setAuthAccount({
          uid: fresh.uid,
          email: resolveUserEmail(fresh),
          photoUrl: resolveUserPhotoUrl(fresh),
          provider: detectPrimaryProvider(fresh),
          isAnonymous: fresh.isAnonymous,
          emailVerified: fresh.emailVerified,
        });
      }
    }
    return true;
  } catch (err: any) {
    console.warn('applyEmailVerificationCode failed:', err?.code || err);
    return false;
  }
}

/**
 * Перезагружает профиль текущего пользователя из Firebase Auth, чтобы мгновенно
 * подтянуть статус `emailVerified: true`, если ссылка была открыта в соседней вкладке/браузере.
 */
export async function refreshEmailVerificationStatus(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || user.isAnonymous) return false;
  try {
    await user.reload();
    const fresh = auth.currentUser;
    if (!fresh) return false;
    useAppStore.getState().setAuthAccount({
      uid: fresh.uid,
      email: resolveUserEmail(fresh),
      photoUrl: resolveUserPhotoUrl(fresh),
      provider: detectPrimaryProvider(fresh),
      isAnonymous: fresh.isAnonymous,
      emailVerified: fresh.emailVerified,
    });
    return fresh.emailVerified;
  } catch {
    return user.emailVerified;
  }
}

/**
 * Единое пакетное сохранение профиля путешественника (Имя + Стиль аватара)
 * по нажатию кнопки «Сохранить изменения» для экономии квот Firestore.
 */
export async function updateAccountProfile(params: {
  name: string;
  avatarPreset: string;
}): Promise<string> {
  const validation = validateTravelerName(params.name);
  if (!validation.valid) {
    throw new Error(validation.error || 'Некорректное имя');
  }

  const cleanName = validation.cleaned;
  const store = useAppStore.getState();
  const user = auth.currentUser;
  const uid = user?.uid || store.userUid || 'nomad';
  const normalizedPreset = normalizeAvatarPreset(params.avatarPreset, uid);

  const previousName = store.userName;
  const nameChanged = cleanName !== (previousName || '').trim();
  const presetChanged = normalizedPreset !== store.userAvatarPreset;

  if (!nameChanged && !presetChanged) {
    return cleanName;
  }

  store.setUserName(cleanName);
  store.setUserAvatarPreset(normalizedPreset);

  if (user && !user.isAnonymous) {
    if (nameChanged) {
      try {
        await updateProfile(user, { displayName: cleanName });
      } catch {}
    }
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          userName: cleanName,
          displayName: cleanName,
          avatarPreset: normalizedPreset,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Failed to update profile in users/{uid}:', err);
    }
  }

  if (store.libraryCode) {
    try {
      if (nameChanged) {
        await setDoc(
          doc(db, 'libraries', store.libraryCode),
          {
            ownerName: cleanName,
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      }
      const tripsSnap = await getDocs(collection(db, 'libraries', store.libraryCode, 'trips'));
      const tripCodes: string[] = tripsSnap.docs.map((tripDoc) => tripDoc.id);
      if (store.tripCode && !tripCodes.includes(store.tripCode)) {
        tripCodes.push(store.tripCode);
      }
      // Пакетная регистрация автора (P1.2): один коммит на все поездки библиотеки
      await registerAuthorsInTrips(cleanName, tripCodes, store.linkedUids);
      if (user) {
        syncAuthorNotesAcrossTrips({
          uid: user.uid,
          linkedUids: store.linkedUids,
          rebindAuthorIdToUid: !user.isAnonymous,
          userName: cleanName,
          previousUserName: previousName,
          photoUrl: store.userPhotoUrl,
          avatarPreset: normalizedPreset,
          tripCodes,
        }).catch(() => {});
      }
    } catch {}
  }

  return cleanName;
}

export async function signOutFromAccount(): Promise<void> {
  await firebaseSignOut(auth);
  const store = useAppStore.getState();
  store.setLinkedUids([]);
  store.setAuthAccount({
    uid: null,
    email: null,
    photoUrl: null,
    provider: null,
    isAnonymous: true,
    emailVerified: null,
  });
  try {
    const anon = await signInAnonymously(auth);
    store.setLinkedUids([anon.user.uid]);
    store.setAuthAccount({
      uid: anon.user.uid,
      email: null,
      photoUrl: null,
      provider: null,
      isAnonymous: true,
      emailVerified: null,
    });
  } catch (err) {
    console.warn('Anonymous re-signin after signOut failed:', err);
  }
}

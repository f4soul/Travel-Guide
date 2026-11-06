import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';

export interface AuthorDoc {
  key: string;
  name: string;
  color?: string;
  uids?: string[];
  photoUrl?: string | null;
  avatarPreset?: string | null;
}

/**
 * Глобальный кэш участников поездок в памяти.
 * Позволяет открывать модальное окно «Безопасность и доступ» мгновенно
 * с уже готовым списком участников без задержек и прыжков высоты.
 */
export const authorsCacheByTrip = new Map<string, AuthorDoc[]>();

/**
 * Фоновый ленивый прогрев участников для списка поездок в библиотеке.
 * Выполняется в неблокирующем режиме без спама в Firestore.
 */
export async function prefetchTripAuthors(tripCodes: string[]): Promise<void> {
  const codesToFetch = Array.from(new Set(tripCodes.filter((code) => Boolean(code) && !authorsCacheByTrip.has(code))));
  if (codesToFetch.length === 0) return;

  for (const code of codesToFetch) {
    try {
      const snap = await getDocs(collection(db, 'trips', code, 'authors'));
      const list: AuthorDoc[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          key: d.id,
          name: data.name || d.id,
          color: data.color,
          uids: data.uids || [],
          photoUrl: data.photoUrl || null,
          avatarPreset: data.avatarPreset || null,
        };
      });
      authorsCacheByTrip.set(code, list);
    } catch (e) {
      // Молчаливый фоновый предзагрузчик не должен ломать рантайм
      console.debug('Background prefetch authors skip for', code, e);
    }
  }
}

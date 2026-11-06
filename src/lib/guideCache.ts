// Local guide cache using IndexedDB with fallback to localStorage
const DB_NAME = 'nomadic_cache';
const STORE_NAME = 'guides';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'tripCode' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

interface CachedGuide {
  tripCode: string;
  markdown: string;
  updatedAt: number;
}

const memoryGuideCache = new Map<string, string>();

/**
 * Синхронное чтение путеводителя из оперативной памяти (или localStorage-фоллбэка).
 * Гарантирует мгновенное переключение между поездками в 1 кадр без мелькания старого текста.
 */
export function getCachedGuideSync(tripCode: string | null | undefined): string | null {
  if (!tripCode) return null;
  const inMemory = memoryGuideCache.get(tripCode);
  if (inMemory !== undefined) return inMemory;

  try {
    const item = localStorage.getItem(`cached_guide_${tripCode}`);
    if (item) {
      const parsed = JSON.parse(item);
      if (typeof parsed?.markdown === 'string' && parsed.markdown.length > 0) {
        memoryGuideCache.set(tripCode, parsed.markdown);
        return parsed.markdown;
      }
    }
  } catch {
    // Ignore fallback errors
  }
  return null;
}

export async function getCachedGuide(tripCode: string): Promise<string | null> {
  if (!tripCode) return null;
  const inMemory = memoryGuideCache.get(tripCode);
  if (inMemory !== undefined) return inMemory;

  try {
    const db = await openDB();
    if (db) {
      const result = await new Promise<string | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(tripCode);
        req.onsuccess = () => {
          resolve(req.result ? (req.result as CachedGuide).markdown : null);
        };
        req.onerror = () => resolve(null);
      });
      if (result) {
        memoryGuideCache.set(tripCode, result);
        return result;
      }
    }
  } catch (e) {
    console.warn('IndexedDB read error, falling back to localStorage:', e);
  }

  // LocalStorage fallback
  try {
    const item = localStorage.getItem(`cached_guide_${tripCode}`);
    if (item) {
      const parsed = JSON.parse(item);
      if (parsed?.markdown) {
        memoryGuideCache.set(tripCode, parsed.markdown);
        return parsed.markdown;
      }
    }
  } catch {
    // Ignore fallback errors
  }
  return null;
}

export async function setCachedGuide(tripCode: string, markdown: string): Promise<void> {
  if (!tripCode || !markdown) return;
  memoryGuideCache.set(tripCode, markdown);
  const entry: CachedGuide = {
    tripCode,
    markdown,
    updatedAt: Date.now()
  };

  try {
    const db = await openDB();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(entry);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
      });
      return;
    }
  } catch (e) {
    console.warn('IndexedDB write error, falling back to localStorage:', e);
  }

  // LocalStorage fallback
  try {
    localStorage.setItem(`cached_guide_${tripCode}`, JSON.stringify(entry));
  } catch {
    // Ignore quota errors on large guides
  }
}

export async function deleteCachedGuide(tripCode: string): Promise<void> {
  if (!tripCode) return;
  memoryGuideCache.delete(tripCode);
  try {
    const db = await openDB();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(tripCode);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      });
    }
  } catch {
    // Ignore IDB delete errors
  }

  try {
    localStorage.removeItem(`cached_guide_${tripCode}`);
  } catch {
    // Ignore storage errors
  }
}

export async function migrateCachedGuide(oldCode: string, newCode: string): Promise<string | null> {
  if (!oldCode || !newCode) return null;
  const markdown = await getCachedGuide(oldCode);
  if (markdown) {
    await setCachedGuide(newCode, markdown);
  }
  await deleteCachedGuide(oldCode);
  return markdown;
}

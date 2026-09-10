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

export interface CachedGuide {
  tripCode: string;
  markdown: string;
  updatedAt: number;
}

export async function getCachedGuide(tripCode: string): Promise<string | null> {
  if (!tripCode) return null;
  try {
    const db = await openDB();
    if (db) {
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(tripCode);
        req.onsuccess = () => {
          resolve(req.result ? (req.result as CachedGuide).markdown : null);
        };
        req.onerror = () => resolve(null);
      });
    }
  } catch (e) {
    console.warn('IndexedDB read error, falling back to localStorage:', e);
  }

  // LocalStorage fallback
  try {
    const item = localStorage.getItem(`cached_guide_${tripCode}`);
    if (item) {
      const parsed = JSON.parse(item);
      return parsed.markdown || null;
    }
  } catch {
    // Ignore fallback errors
  }
  return null;
}

export async function setCachedGuide(tripCode: string, markdown: string): Promise<void> {
  if (!tripCode || !markdown) return;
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
        req.onerror = () => reject(req.error);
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

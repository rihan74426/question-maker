import { BankQuestion, PaperPattern, QuestionPaper } from '../types';

export type SaveStatusState = 'idle' | 'saving' | 'saved' | 'error';

export interface SaveStatus {
  state: SaveStatusState;
  lastSavedAt?: number;
  error?: string;
  backend: 'indexeddb' | 'localStorage' | 'memory';
}

export interface WriteResult {
  ok: boolean;
  error?: string;
  backend: 'indexeddb' | 'localStorage' | 'memory';
}

export interface HydratedDocStore {
  papers: QuestionPaper[] | null;
  bank: BankQuestion[] | null;
  customPatterns: PaperPattern[] | null;
  backend: 'indexeddb' | 'localStorage' | 'memory';
  error?: string;
}

const DB_NAME = 'qpm_storage_v1';
const DB_VERSION = 1;
const STORE_DOCS = 'docs';

const DOC_KEYS = {
  papers: 'papers',
  bank: 'bank',
  customPatterns: 'customPatterns',
  schemaVersion: 'schemaVersion',
} as const;

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDBAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
  } catch {
    return false;
  }
}

function openDB(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DOCS)) {
          db.createObjectStore(STORE_DOCS);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        cachedDbPromise = null;
        reject(req.error ?? new Error('IndexedDB failed to open.'));
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        reject(new Error('IndexedDB open was blocked by another tab.'));
      };
    } catch (err) {
      cachedDbPromise = null;
      reject(err instanceof Error ? err : new Error('IndexedDB unavailable.'));
    }
  });
  return cachedDbPromise;
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_DOCS, 'readonly');
      const store = tx.objectStore(STORE_DOCS);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error ?? new Error(`Failed reading "${key}".`));
    } catch (err) {
      reject(err instanceof Error ? err : new Error(`Failed reading "${key}".`));
    }
  });
}

function idbPut<T>(db: IDBDatabase, key: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_DOCS, 'readwrite');
      const store = tx.objectStore(STORE_DOCS);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed saving "${key}".`));
      tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted while saving "${key}".`));
    } catch (err) {
      reject(err instanceof Error ? err : new Error(`Failed saving "${key}".`));
    }
  });
}

function formatStorageError(err: unknown): string {
  if (err && typeof err === 'object') {
    const name = 'name' in err ? String((err as { name?: unknown }).name || '') : '';
    const msg = 'message' in err ? String((err as { message?: unknown }).message || '') : '';
    if (name === 'QuotaExceededError' || /quota/i.test(msg)) {
      return 'Browser storage is full. Export a backup JSON and delete old papers to free space.';
    }
    if (msg) return msg;
  }
  return 'Could not save to browser storage.';
}

/**
 * Loads papers, question bank, and custom patterns from IndexedDB.
 * Automatically migrates existing localStorage documents on first run
 * without removing the legacy keys until a verified write succeeds.
 */
export async function hydrateDocStore(legacy: {
  papers: QuestionPaper[];
  bank: BankQuestion[];
  customPatterns: PaperPattern[];
}): Promise<HydratedDocStore> {
  if (!isIndexedDBAvailable()) {
    return {
      papers: null,
      bank: null,
      customPatterns: null,
      backend: 'localStorage',
    };
  }
  try {
    const db = await openDB();
    const [existingPapers, existingBank, existingPatterns] = await Promise.all([
      idbGet<QuestionPaper[]>(db, DOC_KEYS.papers),
      idbGet<BankQuestion[]>(db, DOC_KEYS.bank),
      idbGet<PaperPattern[]>(db, DOC_KEYS.customPatterns),
    ]);

    if (Array.isArray(existingPapers) && existingPapers.length > 0) {
      return {
        papers: existingPapers,
        bank: Array.isArray(existingBank) ? existingBank : null,
        customPatterns: Array.isArray(existingPatterns) ? existingPatterns : null,
        backend: 'indexeddb',
      };
    }

    // One-time migration from legacy localStorage into IndexedDB
    await Promise.all([
      idbPut(db, DOC_KEYS.papers, legacy.papers),
      idbPut(db, DOC_KEYS.bank, legacy.bank),
      idbPut(db, DOC_KEYS.customPatterns, legacy.customPatterns),
      idbPut(db, DOC_KEYS.schemaVersion, 1),
    ]);

    return {
      papers: legacy.papers,
      bank: legacy.bank,
      customPatterns: legacy.customPatterns,
      backend: 'indexeddb',
    };
  } catch (err) {
    return {
      papers: null,
      bank: null,
      customPatterns: null,
      backend: 'localStorage',
      error: formatStorageError(err),
    };
  }
}

export async function persistDocStoreKey<T>(
  key: 'papers' | 'bank' | 'customPatterns',
  value: T,
  localFallback: (v: T) => { ok: boolean; error?: string }
): Promise<WriteResult> {
  if (isIndexedDBAvailable()) {
    try {
      const db = await openDB();
      await idbPut(db, key, value);
      // Mirror lightweight backup to localStorage best-effort, never blocking IndexedDB success
      try {
        localFallback(value);
      } catch {
        // IndexedDB already succeeded; ignore legacy mirror quota error
      }
      return { ok: true, backend: 'indexeddb' };
    } catch (err) {
      const fallbackRes = localFallback(value);
      if (fallbackRes.ok) {
        return { ok: true, backend: 'localStorage' };
      }
      return {
        ok: false,
        backend: 'memory',
        error: fallbackRes.error || formatStorageError(err),
      };
    }
  }

  const res = localFallback(value);
  return {
    ok: res.ok,
    backend: res.ok ? 'localStorage' : 'memory',
    error: res.error,
  };
}

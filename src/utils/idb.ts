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

export type DocStoreKey = 'papers' | 'bank' | 'customPatterns';

export interface StorageEnvelope<T> {
  __envelope: true;
  version: number;
  generation: number;
  committedAt: string;
  data: T;
}

export interface UnwrappedDataset<T> {
  data: T;
  generation: number;
  committedAt: string | null;
  version: number;
}

interface StorageMetaRecord {
  generation: number;
  committedAt: string;
  backend: 'indexeddb' | 'localStorage';
}

type StorageMetaMap = Partial<Record<DocStoreKey, StorageMetaRecord>>;

const DB_NAME = 'qpm_storage_v1';
const DB_VERSION = 1;
const STORE_DOCS = 'docs';
const ENVELOPE_VERSION = 1;
const META_LS_KEY = 'qpm_storage_meta_v1';

const DOC_KEYS = {
  papers: 'papers',
  bank: 'bank',
  customPatterns: 'customPatterns',
  schemaVersion: 'schemaVersion',
} as const;

let cachedDbPromise: Promise<IDBDatabase> | null = null;
const keyQueues = new Map<DocStoreKey, Promise<WriteResult>>();
const lastKnownGeneration = new Map<DocStoreKey, number>();

export function createEnvelope<T>(data: T, generation: number, committedAt = new Date().toISOString()): StorageEnvelope<T> {
  return {
    __envelope: true,
    version: ENVELOPE_VERSION,
    generation,
    committedAt,
    data,
  };
}

export function unwrapEnvelope<T>(raw: unknown): UnwrappedDataset<T> | null {
  if (raw === undefined || raw === null) return null;
  if (
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    (raw as Partial<StorageEnvelope<T>>).__envelope === true &&
    'data' in (raw as Record<string, unknown>)
  ) {
    const env = raw as StorageEnvelope<T>;
    if (!Array.isArray(env.data)) return null;
    const gen = typeof env.generation === 'number' && Number.isFinite(env.generation) ? env.generation : 0;
    const ver = typeof env.version === 'number' && Number.isFinite(env.version) ? env.version : 1;
    const committedAt = typeof env.committedAt === 'string' ? env.committedAt : null;
    return {
      data: env.data,
      generation: gen,
      committedAt,
      version: ver,
    };
  }
  if (Array.isArray(raw)) {
    return {
      data: raw as unknown as T,
      generation: 0,
      committedAt: null,
      version: 0,
    };
  }
  return null;
}

export function pickNewestDataset<T>(
  idbEntry: UnwrappedDataset<T> | null,
  fallbackEntry: UnwrappedDataset<T> | null
): { source: 'indexeddb' | 'localStorage' | 'none'; dataset: UnwrappedDataset<T> | null } {
  if (!idbEntry && !fallbackEntry) return { source: 'none', dataset: null };
  if (idbEntry && !fallbackEntry) return { source: 'indexeddb', dataset: idbEntry };
  if (!idbEntry && fallbackEntry) return { source: 'localStorage', dataset: fallbackEntry };

  const idb = idbEntry!;
  const fb = fallbackEntry!;
  if (fb.generation > idb.generation) {
    return { source: 'localStorage', dataset: fb };
  }
  if (idb.generation > fb.generation) {
    return { source: 'indexeddb', dataset: idb };
  }
  // Equal generation: prefer newer timestamp if both present, else IndexedDB
  if (fb.committedAt && idb.committedAt) {
    const fbTime = Date.parse(fb.committedAt);
    const idbTime = Date.parse(idb.committedAt);
    if (Number.isFinite(fbTime) && Number.isFinite(idbTime) && fbTime > idbTime) {
      return { source: 'localStorage', dataset: fb };
    }
  }
  return { source: 'indexeddb', dataset: idb };
}

function isIndexedDBAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
  } catch {
    return false;
  }
}

function readMetaMap(): StorageMetaMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(META_LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as StorageMetaMap) : {};
  } catch {
    return {};
  }
}

function writeMetaEntry(key: DocStoreKey, record: StorageMetaRecord): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const map = readMetaMap();
    map[key] = record;
    window.localStorage.setItem(META_LS_KEY, JSON.stringify(map));
  } catch {
    // Companion meta write is best-effort
  }
}

function nextGeneration(key: DocStoreKey, currentIdbGen = 0): number {
  const metaGen = readMetaMap()[key]?.generation ?? 0;
  const memGen = lastKnownGeneration.get(key) ?? 0;
  const next = Math.max(metaGen, memGen, currentIdbGen) + 1;
  lastKnownGeneration.set(key, next);
  return next;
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

function idbPutBatch(db: IDBDatabase, entries: Array<[string, unknown]>): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_DOCS, 'readwrite');
      const store = tx.objectStore(STORE_DOCS);
      for (const [key, value] of entries) {
        store.put(value, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed saving batch to IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB batch transaction aborted.'));
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Failed saving batch to IndexedDB.'));
    }
  });
}

function idbPut<T>(db: IDBDatabase, key: string, value: T): Promise<void> {
  return idbPutBatch(db, [[key, value]]);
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
 * Loads papers, question bank, and custom patterns from IndexedDB with
 * generation-aware recovery against newer localStorage fallback writes.
 * Performs one-time legacy migration inside a single atomic transaction.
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
    const [rawPapers, rawBank, rawPatterns] = await Promise.all([
      idbGet<unknown>(db, DOC_KEYS.papers),
      idbGet<unknown>(db, DOC_KEYS.bank),
      idbGet<unknown>(db, DOC_KEYS.customPatterns),
    ]);

    const meta = readMetaMap();
    const idbPapers = unwrapEnvelope<QuestionPaper[]>(rawPapers);
    const idbBank = unwrapEnvelope<BankQuestion[]>(rawBank);
    const idbPatterns = unwrapEnvelope<PaperPattern[]>(rawPatterns);

    const hasIdbPapers = Boolean(idbPapers && idbPapers.data.length > 0);
    if (hasIdbPapers || idbBank || idbPatterns) {
      const fbPapers: UnwrappedDataset<QuestionPaper[]> | null = meta.papers
        ? {
            data: legacy.papers,
            generation: meta.papers.generation,
            committedAt: meta.papers.committedAt,
            version: ENVELOPE_VERSION,
          }
        : null;
      const fbBank: UnwrappedDataset<BankQuestion[]> | null = meta.bank
        ? {
            data: legacy.bank,
            generation: meta.bank.generation,
            committedAt: meta.bank.committedAt,
            version: ENVELOPE_VERSION,
          }
        : null;
      const fbPatterns: UnwrappedDataset<PaperPattern[]> | null = meta.customPatterns
        ? {
            data: legacy.customPatterns,
            generation: meta.customPatterns.generation,
            committedAt: meta.customPatterns.committedAt,
            version: ENVELOPE_VERSION,
          }
        : null;

      const bestPapers = pickNewestDataset(idbPapers, fbPapers);
      const bestBank = pickNewestDataset(idbBank, fbBank);
      const bestPatterns = pickNewestDataset(idbPatterns, fbPatterns);

      if (bestPapers.dataset) lastKnownGeneration.set('papers', bestPapers.dataset.generation);
      if (bestBank.dataset) lastKnownGeneration.set('bank', bestBank.dataset.generation);
      if (bestPatterns.dataset) lastKnownGeneration.set('customPatterns', bestPatterns.dataset.generation);

      // Self-heal stale IndexedDB entries if a newer localStorage fallback was recovered
      const repairs: Array<[string, unknown]> = [];
      if (bestPapers.source === 'localStorage' && bestPapers.dataset) {
        repairs.push([
          DOC_KEYS.papers,
          createEnvelope(bestPapers.dataset.data, bestPapers.dataset.generation, bestPapers.dataset.committedAt ?? undefined),
        ]);
      }
      if (bestBank.source === 'localStorage' && bestBank.dataset) {
        repairs.push([
          DOC_KEYS.bank,
          createEnvelope(bestBank.dataset.data, bestBank.dataset.generation, bestBank.dataset.committedAt ?? undefined),
        ]);
      }
      if (bestPatterns.source === 'localStorage' && bestPatterns.dataset) {
        repairs.push([
          DOC_KEYS.customPatterns,
          createEnvelope(bestPatterns.dataset.data, bestPatterns.dataset.generation, bestPatterns.dataset.committedAt ?? undefined),
        ]);
      }
      if (repairs.length > 0) {
        try {
          await idbPutBatch(db, repairs);
        } catch {
          // Best-effort repair; we still return the newest recovered data
        }
      }

      const usedFallback =
        bestPapers.source === 'localStorage' ||
        bestBank.source === 'localStorage' ||
        bestPatterns.source === 'localStorage';

      return {
        papers: bestPapers.dataset ? bestPapers.dataset.data : null,
        bank: bestBank.dataset ? bestBank.dataset.data : null,
        customPatterns: bestPatterns.dataset ? bestPatterns.dataset.data : null,
        backend: usedFallback && repairs.length === 0 ? 'localStorage' : 'indexeddb',
      };
    }

    // One-time migration from legacy localStorage into IndexedDB in ONE atomic transaction
    const now = new Date().toISOString();
    const papersGen = nextGeneration('papers', 0);
    const bankGen = nextGeneration('bank', 0);
    const patternsGen = nextGeneration('customPatterns', 0);

    await idbPutBatch(db, [
      [DOC_KEYS.papers, createEnvelope(legacy.papers, papersGen, now)],
      [DOC_KEYS.bank, createEnvelope(legacy.bank, bankGen, now)],
      [DOC_KEYS.customPatterns, createEnvelope(legacy.customPatterns, patternsGen, now)],
      [DOC_KEYS.schemaVersion, ENVELOPE_VERSION],
    ]);

    writeMetaEntry('papers', { generation: papersGen, committedAt: now, backend: 'indexeddb' });
    writeMetaEntry('bank', { generation: bankGen, committedAt: now, backend: 'indexeddb' });
    writeMetaEntry('customPatterns', { generation: patternsGen, committedAt: now, backend: 'indexeddb' });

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

async function writeDocStoreKeyNow<T>(
  key: DocStoreKey,
  value: T,
  localFallback: (v: T) => { ok: boolean; error?: string }
): Promise<WriteResult> {
  const committedAt = new Date().toISOString();
  const generation = nextGeneration(key);
  const envelope = createEnvelope(value, generation, committedAt);

  if (isIndexedDBAvailable()) {
    try {
      const db = await openDB();
      await idbPut(db, key, envelope);
      writeMetaEntry(key, { generation, committedAt, backend: 'indexeddb' });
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
        writeMetaEntry(key, { generation, committedAt, backend: 'localStorage' });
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
  if (res.ok) {
    writeMetaEntry(key, { generation, committedAt, backend: 'localStorage' });
  }
  return {
    ok: res.ok,
    backend: res.ok ? 'localStorage' : 'memory',
    error: res.error,
  };
}

/**
 * Serializes writes per key so overlapping async saves cannot commit out of order.
 */
export function persistDocStoreKey<T>(
  key: DocStoreKey,
  value: T,
  localFallback: (v: T) => { ok: boolean; error?: string }
): Promise<WriteResult> {
  const prev = keyQueues.get(key) ?? Promise.resolve<WriteResult>({ ok: true, backend: 'indexeddb' });
  const next = prev
    .catch(() => undefined)
    .then(() => writeDocStoreKeyNow(key, value, localFallback));
  keyQueues.set(key, next);
  return next;
}

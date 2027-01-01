export interface DraftPhotoItem {
  id: string;
  dataUrl: string;
  name: string;
  addedAt: number;
}

const DRAFT_DB_NAME = 'qpm_photo_drafts_v1';
const DRAFT_STORE = 'drafts';
const DRAFT_KEY = 'active_photo_batch';
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_DRAFT_TOTAL_BYTES = 14 * 1024 * 1024; // 14 MB cap

interface StoredDraftPayload {
  photos: DraftPhotoItem[];
  savedAt: number;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

export function getTotalPhotoBytes(photos: Array<{ dataUrl: string }>): number {
  return photos.reduce((sum, p) => sum + estimateDataUrlBytes(p.dataUrl), 0);
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexeddb_unavailable'));
      return;
    }
    const req = indexedDB.open(DRAFT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        db.createObjectStore(DRAFT_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('idb_open_failed'));
  });
}

export async function loadPhotoDraft(): Promise<DraftPhotoItem[]> {
  try {
    const db = await openDraftDb();
    const record = await new Promise<StoredDraftPayload | undefined>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE, 'readonly');
      const req = tx.objectStore(DRAFT_STORE).get(DRAFT_KEY);
      req.onsuccess = () => resolve(req.result as StoredDraftPayload | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record || !Array.isArray(record.photos)) return [];
    if (Date.now() - (record.savedAt ?? 0) > DRAFT_TTL_MS) {
      void clearPhotoDraft();
      return [];
    }
    return record.photos.filter(
      (p) => p && typeof p.id === 'string' && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/')
    );
  } catch {
    return [];
  }
}

export async function savePhotoDraft(photos: DraftPhotoItem[]): Promise<boolean> {
  try {
    if (photos.length === 0) {
      await clearPhotoDraft();
      return true;
    }
    if (getTotalPhotoBytes(photos) > MAX_DRAFT_TOTAL_BYTES) {
      return false;
    }
    const db = await openDraftDb();
    const payload: StoredDraftPayload = {
      photos,
      savedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      tx.objectStore(DRAFT_STORE).put(payload, DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function clearPhotoDraft(): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      tx.objectStore(DRAFT_STORE).delete(DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup failure
  }
}

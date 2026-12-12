import type { ParsedDocumentResult } from '../utils/documentParser';

export interface HistoryEntry {
  id: string;
  createdAt: number;
  title: string;
  documentType: 'invoice' | 'text';
  imageDataUrl: string | null;
  parsed: ParsedDocumentResult;
}

const DB_NAME = 'persian_voice_reader_db';
const STORE_NAME = 'scan_history';
const DB_VERSION = 1;
const FALLBACK_KEY = 'persian_voice_reader_history_v1';
const MAX_HISTORY_ITEMS = 25;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function readFallback(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function writeFallback(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // Storage quota exceeded; try saving without images
    try {
      const stripped = entries
        .slice(0, 10)
        .map((e) => ({ ...e, imageDataUrl: null }));
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore
    }
  }
}

export function buildHistoryTitle(parsed: ParsedDocumentResult): string {
  if (parsed.documentType === 'invoice') {
    if (parsed.items.length > 0) {
      return `فاکتور: ${parsed.items[0].name}`;
    }
    return 'فاکتور خرید';
  }
  const firstLine = parsed.paragraphs[0]?.text ?? parsed.fullText ?? 'متن فارسی';
  return firstLine.length > 42 ? `${firstLine.slice(0, 42)}...` : firstLine;
}

export async function listHistoryEntries(): Promise<HistoryEntry[]> {
  try {
    const db = await openDb();
    return await new Promise<HistoryEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as HistoryEntry[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readFallback().sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function saveHistoryEntry(entry: HistoryEntry): Promise<void> {
  try {
    const existing = await listHistoryEntries();
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);

      // Trim oldest entries beyond MAX_HISTORY_ITEMS
      if (existing.length >= MAX_HISTORY_ITEMS) {
        const toDelete = existing.slice(MAX_HISTORY_ITEMS - 1);
        for (const old of toDelete) {
          if (old.id !== entry.id) {
            store.delete(old.id);
          }
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const list = readFallback().filter((e) => e.id !== entry.id);
    list.unshift(entry);
    writeFallback(list);
  }
}

export async function updateHistoryEntryImage(
  id: string,
  imageDataUrl: string | null
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const item = getReq.result as HistoryEntry | undefined;
        if (item) {
          store.put({ ...item, imageDataUrl });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const list = readFallback().map((e) =>
      e.id === id ? { ...e, imageDataUrl } : e
    );
    writeFallback(list);
  }
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeFallback(readFallback().filter((e) => e.id !== id));
  }
}

export async function clearAllHistory(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.removeItem(FALLBACK_KEY);
  }
}

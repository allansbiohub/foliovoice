import {
  AppScreen,
  ListeningHistoryEntry,
  PdfDocumentRecord,
  UserPreferences,
} from "../types";

const DB_NAME = "FolioVoiceDB";
const DB_VERSION = 1;
const STORE_DOCS = "documents";
const STORE_PDFS = "pdfFiles";
const STORE_AUDIO = "audioCache";
const STORE_HISTORY = "history";

const PREFS_KEY = "foliovoice:prefs:v2";
const LEGACY_PREFS_KEY = "foliovoice:prefs:v1";
const SESSION_KEY = "foliovoice:session:v1";
const MAX_CACHED_AUDIO_CLIPS = 400;

export const DEFAULT_PREFERENCES: UserPreferences = {
  voice: "Kore",
  kokoroVoice: "af_heart",
  kokoroDevice: "auto",
  narrationStyle: "audiobook",
  playbackRate: 1.0,
  audioEngine: "kokoro",
  browserVoiceUri: "",
  theme: "light",
  readerFontSize: "md",
  readerLineHeight: "relaxed",
  autoScroll: true,
  keepScreenAwake: false,
  autoResumeOnLoad: true,
  readerViewMode: "transcript",
};

export interface SavedSessionState {
  activeDocumentId: string | null;
  activeScreen: AppScreen;
}

interface AudioCacheEntry {
  key: string;
  blob: Blob;
  lastUsedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        db.createObjectStore(STORE_PDFS);
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        const audioStore = db.createObjectStore(STORE_AUDIO, { keyPath: "key" });
        audioStore.createIndex("lastUsedAt", "lastUsedAt", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const historyStore = db.createObjectStore(STORE_HISTORY, { keyPath: "id" });
        historyStore.createIndex("timestamp", "timestamp", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// --- Preferences & Session (localStorage for synchronous startup) ---

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        ...DEFAULT_PREFERENCES,
        ...parsed,
        playbackRate:
          typeof parsed.playbackRate === "number"
            ? Math.max(0.5, Math.min(2.5, parsed.playbackRate))
            : DEFAULT_PREFERENCES.playbackRate,
      };
    }

    // One-time migration from v1 preferences: preserve user's speed/theme/typography while upgrading to unlimited Kokoro engine
    const legacyRaw = localStorage.getItem(LEGACY_PREFS_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<UserPreferences>;
      return {
        ...DEFAULT_PREFERENCES,
        ...parsed,
        audioEngine: "kokoro",
        kokoroVoice: DEFAULT_PREFERENCES.kokoroVoice,
        kokoroDevice: DEFAULT_PREFERENCES.kokoroDevice,
        playbackRate:
          typeof parsed.playbackRate === "number"
            ? Math.max(0.5, Math.min(2.5, parsed.playbackRate))
            : DEFAULT_PREFERENCES.playbackRate,
      };
    }

    return { ...DEFAULT_PREFERENCES };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSessionState(): SavedSessionState {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return { activeDocumentId: null, activeScreen: "library" };
    const parsed = JSON.parse(raw) as Partial<SavedSessionState>;
    return {
      activeDocumentId: parsed.activeDocumentId ?? null,
      activeScreen: parsed.activeScreen ?? "library",
    };
  } catch {
    return { activeDocumentId: null, activeScreen: "library" };
  }
}

export function saveSessionState(state: SavedSessionState): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

// --- Documents & PDF Blobs (IndexedDB) ---

export async function getAllDocuments(): Promise<PdfDocumentRecord[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, "readonly");
  const docs = await reqToPromise(tx.objectStore(STORE_DOCS).getAll());
  return (docs as PdfDocumentRecord[]).sort((a, b) => {
    const aTime = a.progress.lastPlayedAt ?? a.addedAt;
    const bTime = b.progress.lastPlayedAt ?? b.addedAt;
    return bTime - aTime;
  });
}

export async function saveDocument(doc: PdfDocumentRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_DOCS, "readwrite");
  await reqToPromise(tx.objectStore(STORE_DOCS).put(doc));
}

export async function savePdfBinary(docId: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, "readwrite");
  await reqToPromise(tx.objectStore(STORE_PDFS).put(buffer, docId));
}

export async function getPdfBinary(docId: string): Promise<ArrayBuffer | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, "readonly");
  const res = await reqToPromise(tx.objectStore(STORE_PDFS).get(docId));
  return (res as ArrayBuffer | undefined) ?? null;
}

export async function deleteDocumentStorage(docId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_DOCS, STORE_PDFS], "readwrite");
  tx.objectStore(STORE_DOCS).delete(docId);
  tx.objectStore(STORE_PDFS).delete(docId);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- Audio Clip Cache (IndexedDB with LRU pruning) ---

export async function getCachedAudioBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_AUDIO, "readwrite");
    const store = tx.objectStore(STORE_AUDIO);
    const entry = (await reqToPromise(store.get(key))) as AudioCacheEntry | undefined;
    if (!entry) return null;
    entry.lastUsedAt = Date.now();
    store.put(entry);
    return entry.blob;
  } catch {
    return null;
  }
}

export async function putCachedAudioBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_AUDIO, "readwrite");
    const store = tx.objectStore(STORE_AUDIO);
    await reqToPromise(
      store.put({
        key,
        blob,
        lastUsedAt: Date.now(),
      } satisfies AudioCacheEntry)
    );

    const count = await reqToPromise(store.count());
    if (count > MAX_CACHED_AUDIO_CLIPS) {
      const index = store.index("lastUsedAt");
      const toDelete = count - MAX_CACHED_AUDIO_CLIPS;
      let removed = 0;
      const cursorReq = index.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor && removed < toDelete) {
          cursor.delete();
          removed++;
          cursor.continue();
        }
      };
    }
  } catch {
    // Non-fatal cache write error
  }
}

export async function clearAudioCache(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_AUDIO, "readwrite");
  await reqToPromise(tx.objectStore(STORE_AUDIO).clear());
}

export async function getStorageStats(): Promise<{
  documentCount: number;
  cachedClipCount: number;
  historyCount: number;
}> {
  try {
    const db = await openDB();
    const tx = db.transaction([STORE_DOCS, STORE_AUDIO, STORE_HISTORY], "readonly");
    const [documentCount, cachedClipCount, historyCount] = await Promise.all([
      reqToPromise(tx.objectStore(STORE_DOCS).count()),
      reqToPromise(tx.objectStore(STORE_AUDIO).count()),
      reqToPromise(tx.objectStore(STORE_HISTORY).count()),
    ]);
    return { documentCount, cachedClipCount, historyCount };
  } catch {
    return { documentCount: 0, cachedClipCount: 0, historyCount: 0 };
  }
}

// --- Listening History ---

export async function getListeningHistory(): Promise<ListeningHistoryEntry[]> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_HISTORY, "readonly");
    const items = (await reqToPromise(
      tx.objectStore(STORE_HISTORY).getAll()
    )) as ListeningHistoryEntry[];
    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 100);
  } catch {
    return [];
  }
}

export async function upsertHistoryEntry(entry: ListeningHistoryEntry): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_HISTORY, "readwrite");
    await reqToPromise(tx.objectStore(STORE_HISTORY).put(entry));
  } catch {
    // Non-fatal
  }
}

export async function clearListeningHistory(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_HISTORY, "readwrite");
  await reqToPromise(tx.objectStore(STORE_HISTORY).clear());
}

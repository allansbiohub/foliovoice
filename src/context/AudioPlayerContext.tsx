import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  downloadDocumentPdfFile,
  downloadDocumentTranscriptFile,
  synthesizeAndDownloadAudioWav,
} from "../lib/downloads";
import {
  cancelLowPriorityKokoroJobs,
  getKokoroStatus,
  subscribeKokoroStatus,
  synthesizeKokoroChunk,
  synthesizeWithKokoro,
  warmupKokoro,
} from "../lib/kokoroClient";
import { parseUploadedPdf, ParsePdfProgress } from "../lib/pdfParser";
import { createStarterDocuments } from "../lib/sampleDocuments";
import { splitTextIntoSpeechChunks } from "../lib/textChunker";
import {
  clearAudioCache,
  clearListeningHistory,
  deleteDocumentStorage,
  getAllDocuments,
  getCachedAudioBlob,
  getListeningHistory,
  getStorageStats,
  loadPreferences,
  loadSessionState,
  putCachedAudioBlob,
  saveDocument,
  savePdfBinary,
  savePreferences,
  saveSessionState,
  upsertHistoryEntry,
} from "../lib/storage";
import {
  DEFAULT_MEDIA_ARTWORK,
  getKokoroVoiceProfile,
  getNarrationStylePrompt,
  getVoiceProfile,
} from "../lib/voices";
import {
  AppScreen,
  AudioEngine,
  BookmarkItem,
  KokoroDevicePreference,
  KokoroStatus,
  KokoroVoiceId,
  ListeningHistoryEntry,
  NarrationStyleId,
  PdfDocumentRecord,
  SleepTimerState,
  UserPreferences,
  VoiceId,
} from "../types";

interface AudioPlayerContextValue {
  // Navigation & Global State
  activeScreen: AppScreen;
  setActiveScreen: (screen: AppScreen) => void;
  documents: PdfDocumentRecord[];
  activeDocument: PdfDocumentRecord | null;
  history: ListeningHistoryEntry[];
  preferences: UserPreferences;
  isHydrating: boolean;

  // Upload state
  uploadProgress: ParsePdfProgress | null;
  uploadError: string | null;
  clearUploadError: () => void;
  uploadPdfFile: (file: File) => Promise<void>;

  // Playback state
  isPlaying: boolean;
  isBuffering: boolean;
  currentSegmentIndex: number;
  currentTime: number;
  segmentDuration: number;
  playbackError: string | null;
  clearPlaybackError: () => void;
  switchToOfflineVoiceAndPlay: () => void;
  switchToKokoroAndPlay: () => void;
  kokoroStatus: KokoroStatus;
  warmupKokoroEngine: () => Promise<void>;
  sleepTimer: SleepTimerState;
  wakeLockActive: boolean;

  // Voice preview state
  previewingVoiceId: string | null;
  previewVoice: (voiceId: VoiceId, styleId?: NarrationStyleId) => Promise<void>;
  previewKokoroVoice: (voiceId: KokoroVoiceId) => Promise<void>;
  stopPreview: () => void;

  // Playback controls
  selectDocument: (docId: string, options?: { autoPlay?: boolean; openReader?: boolean }) => void;
  togglePlayPause: () => Promise<void>;
  playFromSegment: (segmentIndex: number, timeOffset?: number, docOverride?: PdfDocumentRecord) => Promise<void>;
  pausePlayback: () => void;
  nextSegment: () => void;
  previousSegment: () => void;
  skipSeconds: (delta: number) => void;
  seekWithinSegment: (seconds: number) => void;
  jumpToPage: (pageNumber: number, autoPlay?: boolean) => void;
  jumpToBookmark: (docId: string, bookmark: BookmarkItem, autoPlay?: boolean) => void;

  // Bookmarks & Document management
  addUserBookmark: (title?: string, note?: string) => Promise<BookmarkItem | null>;
  deleteBookmark: (docId: string, bookmarkId: string) => Promise<void>;
  deleteDocument: (docId: string) => Promise<void>;
  resetDocumentProgress: (docId: string) => Promise<void>;
  clearHistory: () => Promise<void>;

  // Preferences & Timers
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  setPlaybackRate: (rate: number) => void;
  setSleepTimer: (mode: "off" | "minutes" | "chapter", minutes?: number) => void;

  // Storage stats & cache
  storageStats: { documentCount: number; cachedClipCount: number; historyCount: number };
  refreshStorageStats: () => Promise<void>;
  purgeAudioCache: () => Promise<void>;

  // Downloads & Audio Export
  audioExport: {
    documentId: string;
    documentTitle: string;
    completed: number;
    total: number;
    scopeLabel: string;
  } | null;
  downloadDocumentPdf: (doc: PdfDocumentRecord) => Promise<void>;
  downloadDocumentTranscript: (doc: PdfDocumentRecord) => void;
  exportDocumentAudio: (doc: PdfDocumentRecord, scope: "full" | "chapter") => Promise<void>;
  cancelAudioExport: () => void;

  // Helpers
  getActiveChapterTitle: (doc: PdfDocumentRecord | null, segmentIdx: number) => string;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

function makeStudioCacheKey(
  docId: string,
  segmentIndex: number,
  voice: VoiceId,
  style: NarrationStyleId
): string {
  return `${docId}::${segmentIndex}::${voice}::${style}`;
}

function makeKokoroChunkCacheKey(
  docId: string,
  segmentIndex: number,
  chunkIndex: number,
  kokoroVoice: KokoroVoiceId
): string {
  return `kokoro-v2::${docId}::${segmentIndex}::${chunkIndex}::${kokoroVoice}`;
}

function getSegmentSpeechChunks(doc: PdfDocumentRecord, segIdx: number): string[] {
  const seg = doc.segments[segIdx];
  if (!seg) return [];
  const chunks = splitTextIntoSpeechChunks(seg.text);
  return chunks.length > 0 ? chunks : [seg.text];
}

function getChapterTitleForSegment(
  doc: PdfDocumentRecord | null,
  segmentIdx: number
): string {
  if (!doc || doc.bookmarks.length === 0) return "";
  const structural = doc.bookmarks
    .filter((b) => b.source !== "user")
    .sort((a, b) => a.segmentIndex - b.segmentIndex);
  if (structural.length === 0) return "";
  let active = structural[0];
  for (const bm of structural) {
    if (bm.segmentIndex <= segmentIdx) {
      active = bm;
    } else {
      break;
    }
  }
  return active.title;
}

function computeProgressPercent(doc: PdfDocumentRecord, segmentIndex: number): number {
  if (doc.segments.length === 0) return 0;
  if (doc.segments.length === 1) return 100;
  return Math.min(100, Math.round((segmentIndex / (doc.segments.length - 1)) * 100));
}

export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [activeScreen, setActiveScreenState] = useState<AppScreen>(
    () => loadSessionState().activeScreen
  );
  const [documents, setDocuments] = useState<PdfDocumentRecord[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(
    () => loadSessionState().activeDocumentId
  );
  const [history, setHistory] = useState<ListeningHistoryEntry[]>([]);
  const [isHydrating, setIsHydrating] = useState(true);

  // Upload states
  const [uploadProgress, setUploadProgress] = useState<ParsePdfProgress | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Playback states
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [segmentDuration, setSegmentDuration] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerState>({
    mode: "off",
    remainingSeconds: 0,
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [kokoroStatus, setKokoroStatus] = useState<KokoroStatus>(() =>
    getKokoroStatus()
  );
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [storageStats, setStorageStats] = useState({
    documentCount: 0,
    cachedClipCount: 0,
    historyCount: 0,
  });
  const [audioExport, setAudioExport] = useState<{
    documentId: string;
    documentTitle: string;
    completed: number;
    total: number;
    scopeLabel: string;
  } | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Persistent Audio Element & Refs (never unmounted across screens!)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlCacheRef = useRef<Map<string, string>>(new Map());
  const inflightFetchRef = useRef<Map<string, Promise<string>>>(new Map());
  const lowPriorityKeysRef = useRef<Set<string>>(new Set());
  const playRequestIdRef = useRef(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionListenedSecondsRef = useRef<number>(0);
  const lastSaveTickRef = useRef<number>(0);
  const prefetchedForSegKeyRef = useRef<string | null>(null);
  const rateLimitCooldownUntilRef = useRef<number>(0);
  const currentKokoroChunkIndexRef = useRef<number>(0);
  const activeChunkMetaRef = useRef<{
    docId: string;
    segIdx: number;
    chunkIdx: number;
    totalChunks: number;
    src: string;
  } | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // Mutable refs mirroring latest state for stable audio event callbacks
  const documentsRef = useRef<PdfDocumentRecord[]>(documents);
  const activeDocIdRef = useRef<string | null>(activeDocId);
  const activeScreenRef = useRef<AppScreen>(activeScreen);
  const currentSegmentIndexRef = useRef<number>(currentSegmentIndex);
  const preferencesRef = useRef<UserPreferences>(preferences);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const sleepTimerRef = useRef<SleepTimerState>(sleepTimer);

  documentsRef.current = documents;
  activeDocIdRef.current = activeDocId;
  activeScreenRef.current = activeScreen;
  currentSegmentIndexRef.current = currentSegmentIndex;
  preferencesRef.current = preferences;
  isPlayingRef.current = isPlaying;
  sleepTimerRef.current = sleepTimer;

  const activeDocument = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    savePreferences(preferences);
  }, [preferences]);

  // Subscribe to Kokoro Web Worker model download / readiness updates
  useEffect(() => {
    return subscribeKokoroStatus((status) => {
      setKokoroStatus(status);
    });
  }, []);

  const warmupKokoroEngine = useCallback(async () => {
    await warmupKokoro(preferencesRef.current.kokoroDevice);
  }, []);

  const setActiveScreen = useCallback((screen: AppScreen) => {
    setActiveScreenState(screen);
    saveSessionState({
      activeDocumentId: activeDocIdRef.current,
      activeScreen: screen,
    });
  }, []);

  const refreshStorageStats = useCallback(async () => {
    const stats = await getStorageStats();
    setStorageStats(stats);
  }, []);

  // Hydrate library + history from IndexedDB on initial mount
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      try {
        let storedDocs = await getAllDocuments();
        if (storedDocs.length === 0) {
          const starters = createStarterDocuments();
          for (const doc of starters) {
            await saveDocument(doc);
          }
          storedDocs = starters;
        }

        const storedHistory = await getListeningHistory();
        const stats = await getStorageStats();

        if (cancelled) return;

        setDocuments(storedDocs);
        setHistory(storedHistory);
        setStorageStats(stats);

        const session = loadSessionState();
        let initialDoc =
          storedDocs.find((d) => d.id === session.activeDocumentId) ?? storedDocs[0] ?? null;

        if (initialDoc) {
          setActiveDocId(initialDoc.id);
          setCurrentSegmentIndex(initialDoc.progress.segmentIndex);
          setCurrentTime(initialDoc.progress.timeInSegment);
          saveSessionState({
            activeDocumentId: initialDoc.id,
            activeScreen: session.activeScreen,
          });
        }
      } catch (err) {
        console.error("Failed to hydrate FolioVoice library:", err);
      } finally {
        if (!cancelled) setIsHydrating(false);
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist current document's exact playback position to state + IndexedDB
  const persistCurrentProgress = useCallback(
    async (
      docId: string,
      segIdx: number,
      timeInSeg: number,
      additionalSeconds = 0,
      markCompleted = false
    ) => {
      const target = documentsRef.current.find((d) => d.id === docId);
      if (!target) return;

      const clampedSeg = Math.max(0, Math.min(target.segments.length - 1, segIdx));
      const seg = target.segments[clampedSeg];
      const pageNum = seg ? seg.pageNumber : 1;
      const pct = markCompleted ? 100 : computeProgressPercent(target, clampedSeg);
      const now = Date.now();

      const updatedDoc: PdfDocumentRecord = {
        ...target,
        progress: {
          segmentIndex: clampedSeg,
          timeInSegment: Math.max(0, Number.isFinite(timeInSeg) ? timeInSeg : 0),
          pageNumber: pageNum,
          progressPercent: pct,
          totalListenedSeconds: target.progress.totalListenedSeconds + additionalSeconds,
          lastPlayedAt: now,
          completed: markCompleted || target.progress.completed,
        },
      };

      setDocuments((prev) => prev.map((d) => (d.id === docId ? updatedDoc : d)));
      await saveDocument(updatedDoc);

      if (additionalSeconds > 0 || markCompleted) {
        sessionListenedSecondsRef.current += additionalSeconds;
        if (!activeSessionIdRef.current || !activeSessionIdRef.current.startsWith(docId)) {
          activeSessionIdRef.current = `${docId}-${now}`;
        }

        const entry: ListeningHistoryEntry = {
          id: activeSessionIdRef.current,
          documentId: docId,
          documentTitle: target.title,
          pageNumber: pageNum,
          segmentIndex: clampedSeg,
          chapterTitle: getChapterTitleForSegment(target, clampedSeg) || `Page ${pageNum}`,
          progressPercent: pct,
          durationListenedSeconds: Math.round(sessionListenedSecondsRef.current),
          timestamp: now,
        };

        setHistory((prev) => {
          const filtered = prev.filter((h) => h.id !== entry.id);
          return [entry, ...filtered].slice(0, 100);
        });
        await upsertHistoryEntry(entry);
      }
    },
    []
  );

  // Synchronously evict queued low-priority prefetch entries before cancelling them
  // so an immediate high-priority request never awaits a cancelled AbortError promise.
  const cancelPendingPrefetches = useCallback(() => {
    for (const key of lowPriorityKeysRef.current) {
      inflightFetchRef.current.delete(key);
    }
    lowPriorityKeysRef.current.clear();
    cancelLowPriorityKokoroJobs();
  }, []);

  // Fetch or load cached WAV ObjectURL for a single Kokoro sentence chunk (fast 1-2s startup)
  const ensureKokoroChunkAudioUrl = useCallback(
    async (
      doc: PdfDocumentRecord,
      segIdx: number,
      chunkIdx: number,
      kokoroVoice: KokoroVoiceId,
      kokoroDevice: KokoroDevicePreference,
      priority: "high" | "low" = "high"
    ): Promise<string> => {
      const chunks = getSegmentSpeechChunks(doc, segIdx);
      const chunkText = chunks[chunkIdx];
      if (!chunkText) throw new Error("Invalid speech chunk index.");

      const cacheKey = makeKokoroChunkCacheKey(
        doc.id,
        segIdx,
        chunkIdx,
        kokoroVoice
      );
      const memUrl = objectUrlCacheRef.current.get(cacheKey);
      if (memUrl) return memUrl;

      const existingInflight = inflightFetchRef.current.get(cacheKey);
      if (existingInflight) {
        // Promote an already-queued low-priority prefetch to high priority so it cannot be cancelled
        if (priority === "high" && lowPriorityKeysRef.current.has(cacheKey)) {
          lowPriorityKeysRef.current.delete(cacheKey);
          synthesizeKokoroChunk(chunkText, kokoroVoice, {
            devicePref: kokoroDevice,
            priority: "high",
            dedupeKey: cacheKey,
          }).catch(() => {
            // Handled by existingInflight
          });
        }
        return existingInflight;
      }

      if (priority === "low") {
        lowPriorityKeysRef.current.add(cacheKey);
      }

      let promise!: Promise<string>;
      promise = (async () => {
        try {
          const cachedBlob = await getCachedAudioBlob(cacheKey);
          if (cachedBlob) {
            const url = URL.createObjectURL(cachedBlob);
            objectUrlCacheRef.current.set(cacheKey, url);
            return url;
          }

          const wavBlob = await synthesizeKokoroChunk(chunkText, kokoroVoice, {
            devicePref: kokoroDevice,
            priority,
            dedupeKey: cacheKey,
          });

          await putCachedAudioBlob(cacheKey, wavBlob);
          const url = URL.createObjectURL(wavBlob);
          objectUrlCacheRef.current.set(cacheKey, url);
          refreshStorageStats();
          return url;
        } finally {
          lowPriorityKeysRef.current.delete(cacheKey);
          if (inflightFetchRef.current.get(cacheKey) === promise) {
            inflightFetchRef.current.delete(cacheKey);
          }
        }
      })();

      inflightFetchRef.current.set(cacheKey, promise);
      return promise;
    },
    [refreshStorageStats]
  );

  // Deep background lookahead for Kokoro: pre-synthesizes the next 3 sentence chunks (crossing seamlessly into upcoming paragraphs)
  const prefetchUpcomingKokoroChunks = useCallback(
    (
      doc: PdfDocumentRecord,
      fromSegIdx: number,
      fromChunkIdx: number,
      lookaheadCount = 3
    ) => {
      const prefs = preferencesRef.current;
      if (prefs.audioEngine !== "kokoro") return;

      let segIdx = fromSegIdx;
      let chunkIdx = fromChunkIdx + 1;
      let queued = 0;

      while (queued < lookaheadCount && segIdx < doc.segments.length) {
        const chunks = getSegmentSpeechChunks(doc, segIdx);
        if (chunkIdx >= chunks.length) {
          segIdx++;
          chunkIdx = 0;
          continue;
        }

        const key = makeKokoroChunkCacheKey(
          doc.id,
          segIdx,
          chunkIdx,
          prefs.kokoroVoice
        );
        if (
          !objectUrlCacheRef.current.has(key) &&
          !inflightFetchRef.current.has(key)
        ) {
          ensureKokoroChunkAudioUrl(
            doc,
            segIdx,
            chunkIdx,
            prefs.kokoroVoice,
            prefs.kokoroDevice,
            "low"
          ).catch(() => {
            // Prefetch cancelled or failed silently; will synthesize on demand if needed
          });
        }

        queued++;
        chunkIdx++;
      }
    },
    [ensureKokoroChunkAudioUrl]
  );

  // Fetch or load cached WAV ObjectURL for Gemini Studio Cloud TTS segment
  const ensureStudioSegmentAudioUrl = useCallback(
    async (
      doc: PdfDocumentRecord,
      segIdx: number,
      voice: VoiceId,
      styleId: NarrationStyleId
    ): Promise<string> => {
      const seg = doc.segments[segIdx];
      if (!seg) throw new Error("Invalid segment index.");

      const cacheKey = makeStudioCacheKey(doc.id, segIdx, voice, styleId);
      const memUrl = objectUrlCacheRef.current.get(cacheKey);
      if (memUrl) return memUrl;

      const existingInflight = inflightFetchRef.current.get(cacheKey);
      if (existingInflight) return existingInflight;

      const promise = (async () => {
        try {
          const cachedBlob = await getCachedAudioBlob(cacheKey);
          if (cachedBlob) {
            const url = URL.createObjectURL(cachedBlob);
            objectUrlCacheRef.current.set(cacheKey, url);
            return url;
          }

          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: seg.text,
              voice,
              style: getNarrationStylePrompt(styleId),
            }),
          });

          if (!res.ok) {
            let errMsg = `Speech synthesis failed (${res.status}).`;
            try {
              const data = (await res.json()) as {
                error?: string;
                rateLimited?: boolean;
                quotaExhausted?: boolean;
              };
              if (data.error) errMsg = data.error;
              if (data.quotaExhausted) {
                rateLimitCooldownUntilRef.current = Date.now() + 60 * 60 * 1000;
              } else if (res.status === 429 || data.rateLimited) {
                rateLimitCooldownUntilRef.current = Date.now() + 30_000;
              }
            } catch {
              if (res.status === 429) {
                rateLimitCooldownUntilRef.current = Date.now() + 30_000;
              }
            }
            throw new Error(errMsg);
          }

          const wavBlob = await res.blob();
          await putCachedAudioBlob(cacheKey, wavBlob);
          const url = URL.createObjectURL(wavBlob);
          objectUrlCacheRef.current.set(cacheKey, url);
          refreshStorageStats();
          return url;
        } finally {
          inflightFetchRef.current.delete(cacheKey);
        }
      })();

      inflightFetchRef.current.set(cacheKey, promise);
      return promise;
    },
    [refreshStorageStats]
  );

  // Polite single-segment lookahead prefetch for rate-limited Cloud Studio voice
  const prefetchNextStudioSegmentIfReady = useCallback(
    (doc: PdfDocumentRecord, fromIndex: number) => {
      const prefs = preferencesRef.current;
      if (prefs.audioEngine !== "neural") return;
      if (Date.now() < rateLimitCooldownUntilRef.current) return;

      const nextIdx = fromIndex + 1;
      if (nextIdx >= doc.segments.length) return;

      const prefetchMarker = makeStudioCacheKey(
        doc.id,
        nextIdx,
        prefs.voice,
        prefs.narrationStyle
      );
      if (prefetchedForSegKeyRef.current === prefetchMarker) return;
      if (objectUrlCacheRef.current.has(prefetchMarker)) {
        prefetchedForSegKeyRef.current = prefetchMarker;
        return;
      }

      prefetchedForSegKeyRef.current = prefetchMarker;
      ensureStudioSegmentAudioUrl(
        doc,
        nextIdx,
        prefs.voice,
        prefs.narrationStyle
      ).catch(() => {
        if (prefetchedForSegKeyRef.current === prefetchMarker) {
          prefetchedForSegKeyRef.current = null;
        }
      });
    },
    [ensureStudioSegmentAudioUrl]
  );

  // Media Session API updater (enables lock screen / screen-off / Bluetooth controls)
  const syncMediaSession = useCallback(
    (doc: PdfDocumentRecord | null, segIdx: number, playing: boolean) => {
      if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
      if (!doc) {
        navigator.mediaSession.playbackState = "none";
        return;
      }

      const seg = doc.segments[segIdx];
      const pageNum = seg?.pageNumber ?? 1;
      const chapter = getChapterTitleForSegment(doc, segIdx) || doc.author;
      const artworkUrl = doc.coverUrl
        ? doc.coverUrl.startsWith("data:")
          ? doc.coverUrl
          : new URL(doc.coverUrl, window.location.origin).href
        : new URL(DEFAULT_MEDIA_ARTWORK, window.location.origin).href;

      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: doc.title,
          artist: chapter,
          album: `Page ${pageNum} of ${doc.pageCount} · FolioVoice`,
          artwork: [
            { src: artworkUrl, sizes: "512x512", type: "image/jpeg" },
          ],
        });
        navigator.mediaSession.playbackState = playing ? "playing" : "paused";
      } catch {
        // Ignore unsupported browser quirks
      }
    },
    []
  );

  const updateMediaSessionPosition = useCallback(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: audio.duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(audio.duration, Math.max(0, audio.currentTime)),
      });
    } catch {
      // Ignore invalid position state
    }
  }, []);

  // Stop browser speech synthesis cleanly
  const stopBrowserSpeech = useCallback(() => {
    activeUtteranceRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Pause all engines and clear idle background prefetch queue
  const pausePlayback = useCallback(() => {
    playRequestIdRef.current++;
    cancelPendingPrefetches();
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    stopBrowserSpeech();
    setIsPlaying(false);
    setIsBuffering(false);

    const docId = activeDocIdRef.current;
    if (docId) {
      const doc = documentsRef.current.find((d) => d.id === docId) ?? null;
      syncMediaSession(doc, currentSegmentIndexRef.current, false);
      persistCurrentProgress(
        docId,
        currentSegmentIndexRef.current,
        audio?.currentTime ?? 0,
        0
      );
    }
  }, [cancelPendingPrefetches, persistCurrentProgress, stopBrowserSpeech, syncMediaSession]);

  // Core play function for any segment index
  const playFromSegment = useCallback(
    async (
      segmentIndex: number,
      timeOffset = 0,
      docOverride?: PdfDocumentRecord
    ) => {
      const doc =
        docOverride ??
        documentsRef.current.find((d) => d.id === activeDocIdRef.current) ??
        null;
      if (!doc || doc.segments.length === 0) return;

      const clampedIdx = Math.max(0, Math.min(doc.segments.length - 1, segmentIndex));
      const requestId = ++playRequestIdRef.current;

      // Stop any voice preview
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        setPreviewingVoiceId(null);
      }

      setPlaybackError(null);
      setCurrentSegmentIndex(clampedIdx);
      currentSegmentIndexRef.current = clampedIdx;
      setCurrentTime(timeOffset);

      if (docOverride && docOverride.id !== activeDocIdRef.current) {
        activeDocIdRef.current = docOverride.id;
        setActiveDocId(docOverride.id);
        activeSessionIdRef.current = `${docOverride.id}-${Date.now()}`;
        sessionListenedSecondsRef.current = 0;
        saveSessionState({
          activeDocumentId: docOverride.id,
          activeScreen: activeScreenRef.current,
        });
      }

      const prefs = preferencesRef.current;

      // --- Engine B: Device Offline Browser Speech (sentence-chunked to avoid Chrome 15s stall) ---
      if (prefs.audioEngine === "browser") {
        const audio = audioRef.current;
        if (audio && !audio.paused) audio.pause();
        stopBrowserSpeech();

        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setPlaybackError("Device offline speech synthesis is not supported in this browser.");
          setIsPlaying(false);
          return;
        }

        const seg = doc.segments[clampedIdx];
        const voices = window.speechSynthesis.getVoices();
        let selectedVoice: SpeechSynthesisVoice | undefined;
        if (prefs.browserVoiceUri) {
          selectedVoice = voices.find((v) => v.voiceURI === prefs.browserVoiceUri);
        }
        if (!selectedVoice && voices.length > 0) {
          // Prefer natural/neural/enhanced local voices over robotic defaults
          selectedVoice =
            voices.find(
              (v) =>
                v.lang.startsWith("en") &&
                /natural|neural|google us english|samantha|ava|siri|enhanced/i.test(v.name)
            ) ?? voices.find((v) => v.lang.startsWith("en")) ?? voices[0];
        }

        const utteranceChunks = splitTextIntoSpeechChunks(seg.text, {
          firstChunkMaxChars: 140,
          nextChunkMaxChars: 165,
        });
        const effectiveChunks =
          utteranceChunks.length > 0 ? utteranceChunks : [seg.text];

        const estDur = Math.max(2, (seg.wordCount / 2.6) / prefs.playbackRate);
        setSegmentDuration(estDur);
        setIsBuffering(false);
        setIsPlaying(true);
        syncMediaSession(doc, clampedIdx, true);
        persistCurrentProgress(doc.id, clampedIdx, 0, 0);

        const speakChunk = (chunkIdx: number) => {
          if (playRequestIdRef.current !== requestId) return;
          const utterance = new SpeechSynthesisUtterance(effectiveChunks[chunkIdx]);
          utterance.rate = preferencesRef.current.playbackRate;
          if (selectedVoice) utterance.voice = selectedVoice;
          // Hold a strong ref so Chrome never garbage-collects active utterances mid-sentence
          activeUtteranceRef.current = utterance;

          utterance.onend = () => {
            if (playRequestIdRef.current !== requestId) return;
            if (chunkIdx + 1 < effectiveChunks.length) {
              speakChunk(chunkIdx + 1);
              return;
            }
            activeUtteranceRef.current = null;
            const nextIdx = clampedIdx + 1;
            const timer = sleepTimerRef.current;
            if (
              timer.mode === "chapter" &&
              timer.targetSegmentIndex !== undefined &&
              nextIdx >= timer.targetSegmentIndex
            ) {
              setSleepTimerState({ mode: "off", remainingSeconds: 0 });
              pausePlayback();
              return;
            }
            if (nextIdx < doc.segments.length) {
              persistCurrentProgress(doc.id, nextIdx, 0, Math.round(estDur));
              playFromSegment(nextIdx, 0, doc);
            } else {
              persistCurrentProgress(doc.id, clampedIdx, 0, Math.round(estDur), true);
              setIsPlaying(false);
            }
          };

          utterance.onerror = (e) => {
            if (playRequestIdRef.current !== requestId) return;
            if (e.error !== "interrupted" && e.error !== "canceled") {
              setPlaybackError("Offline voice playback encountered an error.");
              setIsPlaying(false);
            }
          };

          window.speechSynthesis.speak(utterance);
        };

        speakChunk(0);
        return;
      }

      // --- Engine A: Kokoro Local Neural (Sentence-by-Sentence Low-Latency Streaming via persistent HTML5 <audio>) ---
      if (prefs.audioEngine === "kokoro") {
        stopBrowserSpeech();
        // Drop any stale background prefetches immediately so user jumps/skips synthesize first
        cancelPendingPrefetches();
        const audio = audioRef.current;
        if (!audio) return;

        const segChunks = getSegmentSpeechChunks(doc, clampedIdx);
        currentKokoroChunkIndexRef.current = 0;
        const firstChunkKey = makeKokoroChunkCacheKey(
          doc.id,
          clampedIdx,
          0,
          prefs.kokoroVoice
        );
        const cachedFirstUrl = objectUrlCacheRef.current.get(firstChunkKey);

        try {
          let url = cachedFirstUrl;
          if (!url) {
            setIsBuffering(true);
            url = await ensureKokoroChunkAudioUrl(
              doc,
              clampedIdx,
              0,
              prefs.kokoroVoice,
              prefs.kokoroDevice,
              "high"
            );
          }

          if (playRequestIdRef.current !== requestId) return;

          activeChunkMetaRef.current = {
            docId: doc.id,
            segIdx: clampedIdx,
            chunkIdx: 0,
            totalChunks: segChunks.length,
            src: url,
          };
          audio.src = url;
          audio.playbackRate = preferencesRef.current.playbackRate;
          if ("preservesPitch" in audio) {
            audio.preservesPitch = true;
          }

          await audio.play();

          if (playRequestIdRef.current !== requestId) return;

          setIsBuffering(false);
          setIsPlaying(true);
          syncMediaSession(doc, clampedIdx, true);
          persistCurrentProgress(doc.id, clampedIdx, 0, 0);

          // Immediately start synthesizing the next 3 upcoming sentences in the background
          prefetchUpcomingKokoroChunks(doc, clampedIdx, 0, 3);
        } catch (err: unknown) {
          if (playRequestIdRef.current !== requestId) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setIsBuffering(false);
          setIsPlaying(false);
          const msg =
            err instanceof Error
              ? err.message
              : "Could not synthesize audio for this passage.";
          setPlaybackError(msg);
        }
        return;
      }

      // --- Engine B: Gemini Studio Cloud Voice (HTML5 <audio> WAV playback) ---
      stopBrowserSpeech();
      activeChunkMetaRef.current = null;
      const audio = audioRef.current;
      if (!audio) return;

      const cacheKey = makeStudioCacheKey(
        doc.id,
        clampedIdx,
        prefs.voice,
        prefs.narrationStyle
      );
      const cachedUrl = objectUrlCacheRef.current.get(cacheKey);

      try {
        let url = cachedUrl;
        if (!url) {
          setIsBuffering(true);
          url = await ensureStudioSegmentAudioUrl(
            doc,
            clampedIdx,
            prefs.voice,
            prefs.narrationStyle
          );
        }

        if (playRequestIdRef.current !== requestId) return;

        audio.src = url;
        audio.playbackRate = preferencesRef.current.playbackRate;
        if ("preservesPitch" in audio) {
          audio.preservesPitch = true;
        }
        if (timeOffset > 0) {
          audio.currentTime = timeOffset;
        }

        await audio.play();

        if (playRequestIdRef.current !== requestId) return;

        setIsBuffering(false);
        setIsPlaying(true);
        syncMediaSession(doc, clampedIdx, true);
        persistCurrentProgress(doc.id, clampedIdx, timeOffset, 0);
      } catch (err: unknown) {
        if (playRequestIdRef.current !== requestId) return;
        setIsBuffering(false);
        setIsPlaying(false);
        const msg =
          err instanceof Error
            ? err.message
            : "Could not play audio for this segment.";
        setPlaybackError(msg);
      }
    },
    [
      cancelPendingPrefetches,
      ensureKokoroChunkAudioUrl,
      ensureStudioSegmentAudioUrl,
      pausePlayback,
      persistCurrentProgress,
      prefetchUpcomingKokoroChunks,
      stopBrowserSpeech,
      syncMediaSession,
    ]
  );

  // Play a specific Kokoro sentence chunk within the active document (used for chunk advancement & +/-15s stepping)
  const playKokoroChunk = useCallback(
    async (doc: PdfDocumentRecord, segIdx: number, chunkIdx: number) => {
      const audio = audioRef.current;
      if (!audio) return;

      const requestId = ++playRequestIdRef.current;
      const prefs = preferencesRef.current;
      const segChunks = getSegmentSpeechChunks(doc, segIdx);

      setCurrentSegmentIndex(segIdx);
      currentSegmentIndexRef.current = segIdx;
      currentKokoroChunkIndexRef.current = chunkIdx;
      setCurrentTime(0);

      const cacheKey = makeKokoroChunkCacheKey(
        doc.id,
        segIdx,
        chunkIdx,
        prefs.kokoroVoice
      );
      const cachedUrl = objectUrlCacheRef.current.get(cacheKey);

      try {
        let url = cachedUrl;
        if (!url) {
          setIsBuffering(true);
          url = await ensureKokoroChunkAudioUrl(
            doc,
            segIdx,
            chunkIdx,
            prefs.kokoroVoice,
            prefs.kokoroDevice,
            "high"
          );
        }

        if (playRequestIdRef.current !== requestId) return;

        activeChunkMetaRef.current = {
          docId: doc.id,
          segIdx,
          chunkIdx,
          totalChunks: segChunks.length,
          src: url,
        };
        audio.src = url;
        audio.playbackRate = preferencesRef.current.playbackRate;
        if ("preservesPitch" in audio) {
          audio.preservesPitch = true;
        }
        await audio.play();

        if (playRequestIdRef.current !== requestId) return;

        setIsBuffering(false);
        setIsPlaying(true);
        syncMediaSession(doc, segIdx, true);
        prefetchUpcomingKokoroChunks(doc, segIdx, chunkIdx, 3);
      } catch (err: unknown) {
        if (playRequestIdRef.current !== requestId) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setIsBuffering(false);
        setIsPlaying(false);
        setPlaybackError(
          err instanceof Error
            ? err.message
            : "Could not synthesize audio for this sentence."
        );
      }
    },
    [ensureKokoroChunkAudioUrl, prefetchUpcomingKokoroChunks, syncMediaSession]
  );

  // Keep latest callbacks in a ref so the persistent <audio> element mounts strictly ONCE
  const audioCallbacksRef = useRef({
    persistCurrentProgress,
    playFromSegment,
    playKokoroChunk,
    prefetchNextStudioSegmentIfReady,
    prefetchUpcomingKokoroChunks,
    syncMediaSession,
    updateMediaSessionPosition,
  });
  audioCallbacksRef.current = {
    persistCurrentProgress,
    playFromSegment,
    playKokoroChunk,
    prefetchNextStudioSegmentIfReady,
    prefetchUpcomingKokoroChunks,
    syncMediaSession,
    updateMediaSessionPosition,
  };

  // Initialize persistent HTML5 <audio> element ONCE for the lifetime of the app
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    if ("preservesPitch" in audio) {
      audio.preservesPitch = true;
    }
    audioRef.current = audio;

    const handleLoadedMetadata = () => {
      setSegmentDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      audio.playbackRate = preferencesRef.current.playbackRate;
      audioCallbacksRef.current.updateMediaSessionPosition();
    };

    const handleTimeUpdate = () => {
      const t = audio.currentTime;
      setCurrentTime(t);

      // Keep lookahead prefetch topped up during playback
      if (
        !audio.paused &&
        Number.isFinite(audio.duration) &&
        audio.duration > 0
      ) {
        const doc = documentsRef.current.find(
          (d) => d.id === activeDocIdRef.current
        );
        if (doc) {
          if (preferencesRef.current.audioEngine === "kokoro") {
            const meta = activeChunkMetaRef.current;
            const segIdx = meta ? meta.segIdx : currentSegmentIndexRef.current;
            const chunkIdx = meta
              ? meta.chunkIdx
              : currentKokoroChunkIndexRef.current;
            audioCallbacksRef.current.prefetchUpcomingKokoroChunks(
              doc,
              segIdx,
              chunkIdx,
              3
            );
          } else if (
            preferencesRef.current.audioEngine === "neural" &&
            (t / audio.duration >= 0.55 || audio.duration - t <= 4)
          ) {
            audioCallbacksRef.current.prefetchNextStudioSegmentIfReady(
              doc,
              currentSegmentIndexRef.current
            );
          }
        }
      }

      const now = Date.now();
      if (now - lastSaveTickRef.current >= 3000) {
        const elapsed =
          lastSaveTickRef.current > 0
            ? (now - lastSaveTickRef.current) / 1000
            : 0;
        lastSaveTickRef.current = now;
        const docId = activeDocIdRef.current;
        if (docId && !audio.paused) {
          audioCallbacksRef.current.persistCurrentProgress(
            docId,
            currentSegmentIndexRef.current,
            t,
            Math.min(10, Math.round(elapsed))
          );
          audioCallbacksRef.current.updateMediaSessionPosition();
        }
      }
    };

    const handlePlay = () => {
      lastSaveTickRef.current = Date.now();
      setIsPlaying(true);
      const doc =
        documentsRef.current.find((d) => d.id === activeDocIdRef.current) ??
        null;
      audioCallbacksRef.current.syncMediaSession(
        doc,
        currentSegmentIndexRef.current,
        true
      );
      audioCallbacksRef.current.updateMediaSessionPosition();
    };

    const handlePause = () => {
      if (!audio.ended) {
        setIsPlaying(false);
      }
    };

    const handleEnded = () => {
      const doc =
        documentsRef.current.find((d) => d.id === activeDocIdRef.current) ??
        null;
      if (!doc) {
        setIsPlaying(false);
        return;
      }

      const prefs = preferencesRef.current;
      const cbs = audioCallbacksRef.current;

      // --- Kokoro Sentence-by-Sentence Gapless Handoff (keeps screen-off OS audio session continuously alive) ---
      if (prefs.audioEngine === "kokoro") {
        const meta = activeChunkMetaRef.current;
        // Guard against stale or duplicate ended events from an already-replaced src
        if (meta && meta.src && audio.src && audio.src !== meta.src) {
          return;
        }

        const finishedSeg =
          meta && meta.docId === doc.id
            ? meta.segIdx
            : currentSegmentIndexRef.current;
        const finishedChunk =
          meta && meta.docId === doc.id
            ? meta.chunkIdx
            : currentKokoroChunkIndexRef.current;
        const totalChunksInSeg =
          meta && meta.docId === doc.id
            ? meta.totalChunks
            : getSegmentSpeechChunks(doc, finishedSeg).length;

        activeChunkMetaRef.current = null;

        let nextSegIdx = finishedSeg;
        let nextChunkIdx = finishedChunk + 1;

        if (nextChunkIdx >= totalChunksInSeg) {
          nextSegIdx = finishedSeg + 1;
          nextChunkIdx = 0;

          // Sleep timer: End of Chapter check at paragraph boundary
          const timer = sleepTimerRef.current;
          if (
            timer.mode === "chapter" &&
            timer.targetSegmentIndex !== undefined &&
            nextSegIdx >= timer.targetSegmentIndex
          ) {
            setSleepTimerState({ mode: "off", remainingSeconds: 0 });
            setIsPlaying(false);
            cbs.persistCurrentProgress(doc.id, nextSegIdx, 0, 2);
            cbs.syncMediaSession(doc, nextSegIdx, false);
            return;
          }

          if (nextSegIdx >= doc.segments.length) {
            setIsPlaying(false);
            cbs.persistCurrentProgress(doc.id, finishedSeg, 0, 2, true);
            cbs.syncMediaSession(doc, finishedSeg, false);
            return;
          }

          cbs.persistCurrentProgress(doc.id, nextSegIdx, 0, 2);
        }

        // Synchronous handoff if the next sentence chunk is already prefetched in RAM
        const nextKey = makeKokoroChunkCacheKey(
          doc.id,
          nextSegIdx,
          nextChunkIdx,
          prefs.kokoroVoice
        );
        const preloadedUrl = objectUrlCacheRef.current.get(nextKey);

        if (preloadedUrl) {
          const handoffReqId = ++playRequestIdRef.current;
          const nextSegChunks = getSegmentSpeechChunks(doc, nextSegIdx);

          setCurrentSegmentIndex(nextSegIdx);
          currentSegmentIndexRef.current = nextSegIdx;
          currentKokoroChunkIndexRef.current = nextChunkIdx;
          setCurrentTime(0);

          activeChunkMetaRef.current = {
            docId: doc.id,
            segIdx: nextSegIdx,
            chunkIdx: nextChunkIdx,
            totalChunks: nextSegChunks.length,
            src: preloadedUrl,
          };

          audio.src = preloadedUrl;
          audio.playbackRate = prefs.playbackRate;
          if ("preservesPitch" in audio) {
            audio.preservesPitch = true;
          }
          audio.play().catch(() => {
            if (playRequestIdRef.current !== handoffReqId) return;
            // Evict potentially stale Blob URL before falling back to full load
            objectUrlCacheRef.current.delete(nextKey);
            activeChunkMetaRef.current = null;
            cbs.playKokoroChunk(doc, nextSegIdx, nextChunkIdx);
          });
          cbs.syncMediaSession(doc, nextSegIdx, true);
          cbs.prefetchUpcomingKokoroChunks(doc, nextSegIdx, nextChunkIdx, 3);
          return;
        }

        cbs.playKokoroChunk(doc, nextSegIdx, nextChunkIdx);
        return;
      }

      // --- Gemini Studio Cloud Voice Segment Advancement ---
      const finishedSeg = currentSegmentIndexRef.current;
      const nextIdx = finishedSeg + 1;

      // Sleep timer: End of Chapter check
      const timer = sleepTimerRef.current;
      if (
        timer.mode === "chapter" &&
        timer.targetSegmentIndex !== undefined &&
        nextIdx >= timer.targetSegmentIndex
      ) {
        setSleepTimerState({ mode: "off", remainingSeconds: 0 });
        setIsPlaying(false);
        cbs.persistCurrentProgress(doc.id, nextIdx, 0, 2);
        cbs.syncMediaSession(doc, nextIdx, false);
        return;
      }

      if (nextIdx < doc.segments.length) {
        cbs.persistCurrentProgress(doc.id, nextIdx, 0, 2);
        cbs.playFromSegment(nextIdx, 0, doc);
      } else {
        setIsPlaying(false);
        cbs.persistCurrentProgress(doc.id, finishedSeg, 0, 2, true);
        cbs.syncMediaSession(doc, finishedSeg, false);
      }
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.pause();
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      for (const url of objectUrlCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      objectUrlCacheRef.current.clear();
    };
  }, []);

  // Save exact progress when page hides / screen locks / browser closes
  useEffect(() => {
    const saveSnapshot = () => {
      const docId = activeDocIdRef.current;
      if (!docId) return;
      const t = audioRef.current?.currentTime ?? 0;
      persistCurrentProgress(docId, currentSegmentIndexRef.current, t, 0);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        saveSnapshot();
      }
    };

    window.addEventListener("pagehide", saveSnapshot);
    window.addEventListener("beforeunload", saveSnapshot);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", saveSnapshot);
      window.removeEventListener("beforeunload", saveSnapshot);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [persistCurrentProgress]);

  // Screen Wake Lock management (optional user toggle; audio still works when screen turns off!)
  useEffect(() => {
    let released = false;

    async function manageWakeLock() {
      if (!("wakeLock" in navigator)) return;

      if (preferences.keepScreenAwake && isPlaying) {
        try {
          if (!wakeLockRef.current) {
            const sentinel = await navigator.wakeLock.request("screen");
            if (released) {
              await sentinel.release();
              return;
            }
            wakeLockRef.current = sentinel;
            setWakeLockActive(true);
            sentinel.addEventListener("release", () => {
              wakeLockRef.current = null;
              setWakeLockActive(false);
            });
          }
        } catch {
          setWakeLockActive(false);
        }
      } else if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // ignore
        }
        wakeLockRef.current = null;
        setWakeLockActive(false);
      }
    }

    manageWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && preferencesRef.current.keepScreenAwake && isPlayingRef.current) {
        manageWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      released = true;
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [preferences.keepScreenAwake, isPlaying]);

  // Sleep Timer countdown interval
  useEffect(() => {
    if (sleepTimer.mode !== "minutes" || !isPlaying) return;
    const interval = window.setInterval(() => {
      setSleepTimerState((prev) => {
        if (prev.mode !== "minutes") return prev;
        if (prev.remainingSeconds <= 1) {
          pausePlayback();
          return { mode: "off", remainingSeconds: 0 };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [sleepTimer.mode, isPlaying, pausePlayback]);

  // Transport Helpers
  const togglePlayPause = useCallback(async () => {
    const doc =
      documentsRef.current.find((d) => d.id === activeDocIdRef.current) ??
      documentsRef.current[0] ??
      null;
    if (!doc) return;

    if (isPlayingRef.current || isBuffering) {
      pausePlayback();
      return;
    }

    const audio = audioRef.current;
    if (
      (preferencesRef.current.audioEngine === "kokoro" ||
        preferencesRef.current.audioEngine === "neural") &&
      audio &&
      audio.src &&
      !audio.ended &&
      audio.readyState >= 2 &&
      doc.id === activeDocIdRef.current
    ) {
      try {
        audio.playbackRate = preferencesRef.current.playbackRate;
        await audio.play();
        setIsPlaying(true);
        syncMediaSession(doc, currentSegmentIndexRef.current, true);
        if (preferencesRef.current.audioEngine === "kokoro") {
          prefetchUpcomingKokoroChunks(
            doc,
            currentSegmentIndexRef.current,
            currentKokoroChunkIndexRef.current,
            3
          );
        }
        return;
      } catch {
        // Fall through to full playFromSegment
      }
    }

    await playFromSegment(
      currentSegmentIndexRef.current,
      audio?.currentTime ?? doc.progress.timeInSegment ?? 0,
      doc
    );
  }, [
    isBuffering,
    pausePlayback,
    playFromSegment,
    prefetchUpcomingKokoroChunks,
    syncMediaSession,
  ]);

  const nextSegment = useCallback(() => {
    const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
    if (!doc) return;
    const nextIdx = Math.min(doc.segments.length - 1, currentSegmentIndexRef.current + 1);
    if (isPlayingRef.current) {
      playFromSegment(nextIdx, 0, doc);
    } else {
      setCurrentSegmentIndex(nextIdx);
      setCurrentTime(0);
      persistCurrentProgress(doc.id, nextIdx, 0, 0);
    }
  }, [persistCurrentProgress, playFromSegment]);

  const previousSegment = useCallback(() => {
    const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
    if (!doc) return;
    const audio = audioRef.current;
    // If more than 3s into current segment, restart current segment; else go back one segment
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const prevIdx = Math.max(0, currentSegmentIndexRef.current - 1);
    if (isPlayingRef.current) {
      playFromSegment(prevIdx, 0, doc);
    } else {
      setCurrentSegmentIndex(prevIdx);
      setCurrentTime(0);
      persistCurrentProgress(doc.id, prevIdx, 0, 0);
    }
  }, [persistCurrentProgress, playFromSegment]);

  const skipSeconds = useCallback(
    (delta: number) => {
      const audio = audioRef.current;
      const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
      if (!doc) return;

      if (preferencesRef.current.audioEngine === "browser" || !audio || !Number.isFinite(audio.duration)) {
        if (delta > 0) nextSegment();
        else previousSegment();
        return;
      }

      const nextTime = audio.currentTime + delta;
      if (nextTime >= audio.duration - 0.25) {
        if (preferencesRef.current.audioEngine === "kokoro") {
          const segIdx = currentSegmentIndexRef.current;
          const chunks = getSegmentSpeechChunks(doc, segIdx);
          const nextChunk = currentKokoroChunkIndexRef.current + 1;
          if (nextChunk < chunks.length) {
            cancelPendingPrefetches();
            playKokoroChunk(doc, segIdx, nextChunk);
            return;
          }
        }
        nextSegment();
      } else if (nextTime < 0) {
        if (
          preferencesRef.current.audioEngine === "kokoro" &&
          currentKokoroChunkIndexRef.current > 0
        ) {
          cancelPendingPrefetches();
          playKokoroChunk(
            doc,
            currentSegmentIndexRef.current,
            currentKokoroChunkIndexRef.current - 1
          );
          return;
        }
        previousSegment();
      } else {
        audio.currentTime = nextTime;
        setCurrentTime(nextTime);
        updateMediaSessionPosition();
      }
    },
    [
      cancelPendingPrefetches,
      nextSegment,
      playKokoroChunk,
      previousSegment,
      updateMediaSessionPosition,
    ]
  );

  const seekWithinSegment = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(audio.duration)) return;
      const clamped = Math.max(0, Math.min(audio.duration, seconds));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
      updateMediaSessionPosition();
    },
    [updateMediaSessionPosition]
  );

  // Register Media Session hardware / lock-screen controls
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ["play", () => { togglePlayPause(); }],
      ["pause", () => { pausePlayback(); }],
      ["previoustrack", () => { previousSegment(); }],
      ["nexttrack", () => { nextSegment(); }],
      ["seekbackward", (details) => { skipSeconds(-(details.seekOffset || 15)); }],
      ["seekforward", (details) => { skipSeconds(details.seekOffset || 15); }],
      ["seekto", (details) => {
        if (typeof details.seekTime === "number") {
          seekWithinSegment(details.seekTime);
        }
      }],
      ["stop", () => { pausePlayback(); }],
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this platform
      }
    }

    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
    };
  }, [nextSegment, pausePlayback, previousSegment, seekWithinSegment, skipSeconds, togglePlayPause]);

  // Select / switch document while preserving outgoing PDF progress & restoring incoming PDF progress
  const selectDocument = useCallback(
    (
      docId: string,
      options?: { autoPlay?: boolean; openReader?: boolean }
    ) => {
      const incoming = documentsRef.current.find((d) => d.id === docId);
      if (!incoming) return;

      const outgoingId = activeDocIdRef.current;
      if (outgoingId && outgoingId !== docId) {
        // Save exact spot of outgoing PDF before switching
        const currentAudioTime = audioRef.current?.currentTime ?? 0;
        persistCurrentProgress(
          outgoingId,
          currentSegmentIndexRef.current,
          currentAudioTime,
          0
        );
        if (isPlayingRef.current && !options?.autoPlay) {
          pausePlayback();
        }
        if (audioRef.current) {
          audioRef.current.removeAttribute("src");
          audioRef.current.load();
        }
        activeSessionIdRef.current = `${docId}-${Date.now()}`;
        sessionListenedSecondsRef.current = 0;
      }

      setActiveDocId(docId);
      activeDocIdRef.current = docId;

      const savedSeg = incoming.progress.segmentIndex;
      const savedTime = incoming.progress.timeInSegment;
      setCurrentSegmentIndex(savedSeg);
      currentSegmentIndexRef.current = savedSeg;
      setCurrentTime(savedTime);
      setSegmentDuration(0);

      const nextScreen = options?.openReader ? "reader" : activeScreenRef.current;
      if (options?.openReader) {
        setActiveScreenState("reader");
      }
      saveSessionState({ activeDocumentId: docId, activeScreen: nextScreen });
      syncMediaSession(incoming, savedSeg, Boolean(options?.autoPlay));

      if (options?.autoPlay) {
        playFromSegment(savedSeg, savedTime, incoming);
      }
    },
    [pausePlayback, persistCurrentProgress, playFromSegment, syncMediaSession]
  );

  const jumpToPage = useCallback(
    (pageNumber: number, autoPlay?: boolean) => {
      const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
      if (!doc) return;
      const pageObj = doc.pages.find((p) => p.pageNumber === pageNumber);
      const segIdx = pageObj ? pageObj.firstSegmentIndex : 0;
      const shouldPlay = autoPlay ?? isPlayingRef.current;

      if (shouldPlay) {
        playFromSegment(segIdx, 0, doc);
      } else {
        setCurrentSegmentIndex(segIdx);
        setCurrentTime(0);
        persistCurrentProgress(doc.id, segIdx, 0, 0);
      }
    },
    [persistCurrentProgress, playFromSegment]
  );

  const jumpToBookmark = useCallback(
    (docId: string, bookmark: BookmarkItem, autoPlay = true) => {
      const targetDoc = documentsRef.current.find((d) => d.id === docId);
      if (!targetDoc) return;

      if (activeDocIdRef.current && activeDocIdRef.current !== docId) {
        persistCurrentProgress(
          activeDocIdRef.current,
          currentSegmentIndexRef.current,
          audioRef.current?.currentTime ?? 0,
          0
        );
      }

      setActiveDocId(docId);
      activeDocIdRef.current = docId;
      setActiveScreenState("reader");
      saveSessionState({ activeDocumentId: docId, activeScreen: "reader" });

      if (autoPlay) {
        playFromSegment(bookmark.segmentIndex, bookmark.timeOffset ?? 0, targetDoc);
      } else {
        setCurrentSegmentIndex(bookmark.segmentIndex);
        setCurrentTime(bookmark.timeOffset ?? 0);
        persistCurrentProgress(docId, bookmark.segmentIndex, bookmark.timeOffset ?? 0, 0);
      }
    },
    [persistCurrentProgress, playFromSegment]
  );

  const uploadPdfFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
        setUploadError("Please select a valid PDF document (.pdf).");
        return;
      }

      setUploadError(null);
      try {
        const { record, buffer } = await parseUploadedPdf(file, (prog) => {
          setUploadProgress(prog);
        });

        await savePdfBinary(record.id, buffer);
        await saveDocument(record);

        setDocuments((prev) => [record, ...prev]);
        setUploadProgress(null);
        await refreshStorageStats();

        // Keep any currently playing PDF running if user wants, or open the newly uploaded PDF in Reader
        // Wait: preserve outgoing PDF progress cleanly and switch Reader to the newly uploaded document!
        const outgoingId = activeDocIdRef.current;
        if (outgoingId && outgoingId !== record.id) {
          persistCurrentProgress(
            outgoingId,
            currentSegmentIndexRef.current,
            audioRef.current?.currentTime ?? 0,
            0
          );
          if (isPlayingRef.current) {
            pausePlayback();
          }
        }

        setActiveDocId(record.id);
        activeDocIdRef.current = record.id;
        setCurrentSegmentIndex(0);
        currentSegmentIndexRef.current = 0;
        setCurrentTime(0);
        setSegmentDuration(0);
        setActiveScreenState("reader");
        saveSessionState({ activeDocumentId: record.id, activeScreen: "reader" });
      } catch (err: unknown) {
        console.error("PDF parse failed:", err);
        setUploadProgress(null);
        setUploadError(
          err instanceof Error
            ? err.message
            : "Failed to parse this PDF file. Please ensure it is not password-protected or corrupted."
        );
      }
    },
    [pausePlayback, persistCurrentProgress, refreshStorageStats]
  );

  const addUserBookmark = useCallback(
    async (customTitle?: string, note?: string): Promise<BookmarkItem | null> => {
      const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
      if (!doc) return null;

      const segIdx = currentSegmentIndexRef.current;
      const seg = doc.segments[segIdx];
      const pageNum = seg?.pageNumber ?? 1;
      const fallbackSnippet = seg
        ? seg.text.slice(0, 56).trim() + (seg.text.length > 56 ? "…" : "")
        : `Page ${pageNum}`;

      const newBookmark: BookmarkItem = {
        id: `user-bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: customTitle?.trim() || fallbackSnippet,
        pageNumber: pageNum,
        segmentIndex: segIdx,
        timeOffset: Math.floor(audioRef.current?.currentTime ?? 0),
        level: 0,
        source: "user",
        note: note?.trim() || undefined,
        createdAt: Date.now(),
      };

      const updated: PdfDocumentRecord = {
        ...doc,
        bookmarks: [...doc.bookmarks, newBookmark],
      };

      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
      await saveDocument(updated);
      return newBookmark;
    },
    []
  );

  const deleteBookmark = useCallback(async (docId: string, bookmarkId: string) => {
    const doc = documentsRef.current.find((d) => d.id === docId);
    if (!doc) return;
    const updated: PdfDocumentRecord = {
      ...doc,
      bookmarks: doc.bookmarks.filter((b) => b.id !== bookmarkId),
    };
    setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    await saveDocument(updated);
  }, []);

  const deleteDocument = useCallback(
    async (docId: string) => {
      if (activeDocIdRef.current === docId) {
        pausePlayback();
        if (audioRef.current) {
          audioRef.current.removeAttribute("src");
          audioRef.current.load();
        }
      }
      await deleteDocumentStorage(docId);
      const remaining = documentsRef.current.filter((d) => d.id !== docId);
      setDocuments(remaining);

      if (activeDocIdRef.current === docId) {
        const nextDoc = remaining[0] ?? null;
        setActiveDocId(nextDoc?.id ?? null);
        activeDocIdRef.current = nextDoc?.id ?? null;
        setCurrentSegmentIndex(nextDoc?.progress.segmentIndex ?? 0);
        setCurrentTime(nextDoc?.progress.timeInSegment ?? 0);
        saveSessionState({
          activeDocumentId: nextDoc?.id ?? null,
          activeScreen: activeScreenRef.current,
        });
      }
      await refreshStorageStats();
    },
    [pausePlayback, refreshStorageStats]
  );

  const resetDocumentProgress = useCallback(async (docId: string) => {
    const doc = documentsRef.current.find((d) => d.id === docId);
    if (!doc) return;
    const updated: PdfDocumentRecord = {
      ...doc,
      progress: {
        segmentIndex: 0,
        timeInSegment: 0,
        pageNumber: 1,
        progressPercent: 0,
        totalListenedSeconds: 0,
        lastPlayedAt: null,
        completed: false,
      },
    };
    setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    await saveDocument(updated);
    if (activeDocIdRef.current === docId) {
      setCurrentSegmentIndex(0);
      setCurrentTime(0);
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
    }
  }, []);

  const clearHistory = useCallback(async () => {
    await clearListeningHistory();
    setHistory([]);
    await refreshStorageStats();
  }, [refreshStorageStats]);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2.5, Math.round(rate * 20) / 20));
    setPreferences((prev) => ({ ...prev, playbackRate: clamped }));
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
      updateMediaSessionPosition();
    }
  }, [updateMediaSessionPosition]);

  const updatePreferences = useCallback(
    (patch: Partial<UserPreferences>) => {
      const prevPrefs = preferencesRef.current;
      const nextPrefs: UserPreferences = {
        ...prevPrefs,
        ...patch,
      };
      setPreferences(nextPrefs);
      preferencesRef.current = nextPrefs;

      if (patch.playbackRate !== undefined && audioRef.current) {
        audioRef.current.playbackRate = patch.playbackRate;
        updateMediaSessionPosition();
      }

      // If voice, style, or engine changed while playing, seamlessly re-render current segment
      const voiceChanged =
        (patch.voice && patch.voice !== prevPrefs.voice) ||
        (patch.kokoroVoice && patch.kokoroVoice !== prevPrefs.kokoroVoice) ||
        (patch.narrationStyle && patch.narrationStyle !== prevPrefs.narrationStyle) ||
        (patch.audioEngine && patch.audioEngine !== prevPrefs.audioEngine);

      if (voiceChanged && isPlayingRef.current) {
        const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
        if (doc) {
          playFromSegment(currentSegmentIndexRef.current, 0, doc);
        }
      }
    },
    [playFromSegment, updateMediaSessionPosition]
  );

  const setSleepTimer = useCallback(
    (mode: "off" | "minutes" | "chapter", minutes = 15) => {
      if (mode === "off") {
        setSleepTimerState({ mode: "off", remainingSeconds: 0 });
        return;
      }
      if (mode === "minutes") {
        setSleepTimerState({
          mode: "minutes",
          remainingSeconds: minutes * 60,
        });
        return;
      }
      // End of current chapter
      const doc = documentsRef.current.find((d) => d.id === activeDocIdRef.current);
      if (!doc) {
        setSleepTimerState({ mode: "off", remainingSeconds: 0 });
        return;
      }
      const nextChapter = doc.bookmarks
        .filter((b) => b.source !== "user" && b.segmentIndex > currentSegmentIndexRef.current)
        .sort((a, b) => a.segmentIndex - b.segmentIndex)[0];

      setSleepTimerState({
        mode: "chapter",
        remainingSeconds: 0,
        targetSegmentIndex: nextChapter ? nextChapter.segmentIndex : doc.segments.length,
      });
    },
    []
  );

  const stopPreview = useCallback(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingVoiceId(null);
  }, []);

  const previewVoice = useCallback(
    async (voiceId: VoiceId, styleId?: NarrationStyleId) => {
      stopPreview();
      if (isPlayingRef.current) {
        pausePlayback();
      }

      const profile = getVoiceProfile(voiceId);
      const effectiveStyle = styleId ?? preferencesRef.current.narrationStyle;
      setPreviewingVoiceId(voiceId);
      setPlaybackError(null);

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: profile.sampleLine,
            voice: voiceId,
            style: getNarrationStylePrompt(effectiveStyle),
          }),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || "Failed to generate voice preview.");
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = preferencesRef.current.playbackRate;
        previewAudioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPreviewingVoiceId(null);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setPreviewingVoiceId(null);
        };
        await audio.play();
      } catch (err: unknown) {
        setPreviewingVoiceId(null);
        setPlaybackError(
          err instanceof Error ? err.message : "Could not preview this voice."
        );
      }
    },
    [pausePlayback, stopPreview]
  );

  const previewKokoroVoice = useCallback(
    async (voiceId: KokoroVoiceId) => {
      stopPreview();
      if (isPlayingRef.current) {
        pausePlayback();
      }

      const profile = getKokoroVoiceProfile(voiceId);
      setPreviewingVoiceId(voiceId);
      setPlaybackError(null);

      try {
        const blob = await synthesizeWithKokoro(profile.sampleLine, voiceId, {
          devicePref: preferencesRef.current.kokoroDevice,
          priority: "high",
        });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = preferencesRef.current.playbackRate;
        if ("preservesPitch" in audio) {
          audio.preservesPitch = true;
        }
        previewAudioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPreviewingVoiceId(null);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setPreviewingVoiceId(null);
        };
        await audio.play();
      } catch (err: unknown) {
        setPreviewingVoiceId(null);
        setPlaybackError(
          err instanceof Error
            ? err.message
            : "Could not preview this Kokoro voice."
        );
      }
    },
    [pausePlayback, stopPreview]
  );

  const purgeAudioCache = useCallback(async () => {
    await clearAudioCache();
    for (const url of objectUrlCacheRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    objectUrlCacheRef.current.clear();
    await refreshStorageStats();
  }, [refreshStorageStats]);

  const downloadDocumentPdf = useCallback(async (doc: PdfDocumentRecord) => {
    try {
      await downloadDocumentPdfFile(doc);
    } catch (err: unknown) {
      setPlaybackError(
        err instanceof Error ? err.message : "Failed to download PDF file."
      );
    }
  }, []);

  const downloadDocumentTranscript = useCallback((doc: PdfDocumentRecord) => {
    downloadDocumentTranscriptFile(doc);
  }, []);

  const cancelAudioExport = useCallback(() => {
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
      exportAbortRef.current = null;
    }
    setAudioExport(null);
  }, []);

  const exportDocumentAudio = useCallback(
    async (doc: PdfDocumentRecord, scope: "full" | "chapter") => {
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
      }
      const controller = new AbortController();
      exportAbortRef.current = controller;
      setPlaybackError(null);

      let startSegment = 0;
      let endSegment = Math.max(0, doc.segments.length - 1);
      let labelSuffix = "";
      let scopeLabel = "Full audiobook";

      if (scope === "chapter") {
        const refSeg =
          doc.id === activeDocIdRef.current
            ? currentSegmentIndexRef.current
            : doc.progress.segmentIndex;
        const structural = doc.bookmarks
          .filter((b) => b.source !== "user")
          .sort((a, b) => a.segmentIndex - b.segmentIndex);

        let currentIdx = -1;
        for (let i = 0; i < structural.length; i++) {
          if (structural[i].segmentIndex <= refSeg) {
            currentIdx = i;
          } else {
            break;
          }
        }
        if (currentIdx >= 0) {
          startSegment = structural[currentIdx].segmentIndex;
          const nextBm = structural[currentIdx + 1];
          endSegment = nextBm
            ? Math.max(startSegment, nextBm.segmentIndex - 1)
            : Math.max(0, doc.segments.length - 1);
          labelSuffix = structural[currentIdx].title;
          scopeLabel = structural[currentIdx].title;
        }
      }

      const total = Math.max(1, endSegment - startSegment + 1);
      setAudioExport({
        documentId: doc.id,
        documentTitle: doc.title,
        completed: 0,
        total,
        scopeLabel,
      });

      try {
        await synthesizeAndDownloadAudioWav({
          doc,
          startSegment,
          endSegment,
          engine: preferencesRef.current.audioEngine,
          voice: preferencesRef.current.voice,
          kokoroVoice: preferencesRef.current.kokoroVoice,
          kokoroDevice: preferencesRef.current.kokoroDevice,
          style: preferencesRef.current.narrationStyle,
          labelSuffix: labelSuffix || undefined,
          signal: controller.signal,
          onProgress: (completed, tot) => {
            setAudioExport({
              documentId: doc.id,
              documentTitle: doc.title,
              completed,
              total: tot,
              scopeLabel,
            });
          },
        });
        await refreshStorageStats();
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setPlaybackError(
          err instanceof Error
            ? err.message
            : "Could not export audio file for this document."
        );
      } finally {
        if (exportAbortRef.current === controller) {
          exportAbortRef.current = null;
          setAudioExport(null);
        }
      }
    },
    [refreshStorageStats]
  );

  const switchToOfflineVoiceAndPlay = useCallback(() => {
    setPlaybackError(null);
    const nextPrefs: UserPreferences = {
      ...preferencesRef.current,
      audioEngine: "browser",
    };
    setPreferences(nextPrefs);
    preferencesRef.current = nextPrefs;

    const doc =
      documentsRef.current.find((d) => d.id === activeDocIdRef.current) ??
      documentsRef.current[0] ??
      null;
    if (doc) {
      playFromSegment(currentSegmentIndexRef.current, 0, doc);
    }
  }, [playFromSegment]);

  const switchToKokoroAndPlay = useCallback(() => {
    setPlaybackError(null);
    const nextPrefs: UserPreferences = {
      ...preferencesRef.current,
      audioEngine: "kokoro",
    };
    setPreferences(nextPrefs);
    preferencesRef.current = nextPrefs;

    const doc =
      documentsRef.current.find((d) => d.id === activeDocIdRef.current) ??
      documentsRef.current[0] ??
      null;
    if (doc) {
      playFromSegment(currentSegmentIndexRef.current, 0, doc);
    }
  }, [playFromSegment]);

  const value: AudioPlayerContextValue = {
    activeScreen,
    setActiveScreen,
    documents,
    activeDocument,
    history,
    preferences,
    isHydrating,
    uploadProgress,
    uploadError,
    clearUploadError: () => setUploadError(null),
    uploadPdfFile,
    isPlaying,
    isBuffering,
    currentSegmentIndex,
    currentTime,
    segmentDuration,
    playbackError,
    clearPlaybackError: () => setPlaybackError(null),
    switchToOfflineVoiceAndPlay,
    switchToKokoroAndPlay,
    kokoroStatus,
    warmupKokoroEngine,
    sleepTimer,
    wakeLockActive,
    previewingVoiceId,
    previewVoice,
    previewKokoroVoice,
    stopPreview,
    selectDocument,
    togglePlayPause,
    playFromSegment,
    pausePlayback,
    nextSegment,
    previousSegment,
    skipSeconds,
    seekWithinSegment,
    jumpToPage,
    jumpToBookmark,
    addUserBookmark,
    deleteBookmark,
    deleteDocument,
    resetDocumentProgress,
    clearHistory,
    updatePreferences,
    setPlaybackRate,
    setSleepTimer,
    storageStats,
    refreshStorageStats,
    purgeAudioCache,
    audioExport,
    downloadDocumentPdf,
    downloadDocumentTranscript,
    exportDocumentAudio,
    cancelAudioExport,
    getActiveChapterTitle: getChapterTitleForSegment,
  };

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error("useAudioPlayer must be used within AudioPlayerProvider");
  }
  return ctx;
}

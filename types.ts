export type AppScreen = "library" | "reader" | "bookmarks" | "history" | "preferences";

export type VoiceId = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";

export type KokoroVoiceId =
  | "af_heart"
  | "af_bella"
  | "af_nicole"
  | "af_sarah"
  | "am_michael"
  | "am_fenrir"
  | "bf_emma"
  | "bm_george";

export type KokoroDevicePreference = "auto" | "wasm" | "webgpu";

export type NarrationStyleId = "audiobook" | "editorial" | "academic" | "conversational";

export type AudioEngine = "kokoro" | "neural" | "browser";

export type ReaderViewMode = "transcript" | "pdf" | "split";

export type BookmarkSource = "pdf-outline" | "toc-page" | "heading" | "user";

export interface SpeechSegment {
  index: number;
  pageNumber: number;
  paragraphIndex: number;
  text: string;
  wordCount: number;
  isHeading?: boolean;
  headingLevel?: number;
}

export interface DocumentPage {
  pageNumber: number;
  wordCount: number;
  firstSegmentIndex: number;
  lastSegmentIndex: number;
}

export interface BookmarkItem {
  id: string;
  title: string;
  pageNumber: number;
  segmentIndex: number;
  timeOffset?: number;
  level: number;
  source: BookmarkSource;
  note?: string;
  createdAt: number;
}

export interface DocumentPlaybackProgress {
  segmentIndex: number;
  timeInSegment: number;
  pageNumber: number;
  progressPercent: number;
  totalListenedSeconds: number;
  lastPlayedAt: number | null;
  completed: boolean;
}

export interface PdfDocumentRecord {
  id: string;
  title: string;
  author: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  wordCount: number;
  estimatedMinutes: number;
  coverUrl: string;
  hasRawPdf: boolean;
  isSample?: boolean;
  tocSource: "pdf-outline" | "toc-page" | "heading" | "none";
  addedAt: number;
  pages: DocumentPage[];
  segments: SpeechSegment[];
  bookmarks: BookmarkItem[];
  progress: DocumentPlaybackProgress;
}

export interface ListeningHistoryEntry {
  id: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  segmentIndex: number;
  chapterTitle: string;
  progressPercent: number;
  durationListenedSeconds: number;
  timestamp: number;
}

export interface UserPreferences {
  voice: VoiceId;
  kokoroVoice: KokoroVoiceId;
  kokoroDevice: KokoroDevicePreference;
  narrationStyle: NarrationStyleId;
  playbackRate: number;
  audioEngine: AudioEngine;
  browserVoiceUri: string;
  theme: "light" | "dark";
  readerFontSize: "sm" | "md" | "lg" | "xl";
  readerLineHeight: "compact" | "relaxed" | "airy";
  autoScroll: boolean;
  keepScreenAwake: boolean;
  autoResumeOnLoad: boolean;
  readerViewMode: ReaderViewMode;
}

export interface KokoroStatus {
  state: "idle" | "loading" | "ready" | "error";
  progress: number;
  detail: string;
  device: "webgpu" | "wasm" | null;
}

export interface SleepTimerState {
  mode: "off" | "minutes" | "chapter";
  remainingSeconds: number;
  targetSegmentIndex?: number;
}

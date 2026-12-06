import React, { useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronUp,
  Download,
  FileAudio,
  FileText,
  FileType,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { DownloadMenu } from "./DownloadMenu";
import { formatClock, formatSpeed } from "../lib/format";
import {
  getKokoroVoiceProfile,
  KOKORO_VOICES,
  NATURAL_VOICES,
  SPEED_PRESETS,
} from "../lib/voices";

type PopoverKind = "speed" | "voice" | "sleep" | null;
type MobilePanelKind = "speed" | "voice" | "sleep" | "download" | null;

export function PersistentPlayerDock() {
  const {
    activeDocument,
    activeScreen,
    setActiveScreen,
    isPlaying,
    isBuffering,
    currentSegmentIndex,
    currentTime,
    segmentDuration,
    playbackError,
    clearPlaybackError,
    switchToOfflineVoiceAndPlay,
    switchToKokoroAndPlay,
    kokoroStatus,
    preferences,
    setPlaybackRate,
    updatePreferences,
    togglePlayPause,
    nextSegment,
    previousSegment,
    skipSeconds,
    seekWithinSegment,
    addUserBookmark,
    sleepTimer,
    setSleepTimer,
    audioExport,
    cancelAudioExport,
    downloadDocumentPdf,
    downloadDocumentTranscript,
    exportDocumentAudio,
    getActiveChapterTitle,
  } = useAudioPlayer();

  const [openPopover, setOpenPopover] = useState<PopoverKind>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<MobilePanelKind>(null);
  const [justBookmarked, setJustBookmarked] = useState(false);
  const popoverContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        popoverContainerRef.current &&
        !popoverContainerRef.current.contains(e.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [openPopover]);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSheetOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [mobileSheetOpen]);

  if (!activeDocument) return null;

  const currentSeg = activeDocument.segments[currentSegmentIndex];
  const currentPage = currentSeg?.pageNumber ?? 1;
  const chapterTitle =
    getActiveChapterTitle(activeDocument, currentSegmentIndex) ||
    `Page ${currentPage}`;
  const docProgressPct =
    activeDocument.segments.length > 1
      ? Math.min(
          100,
          Math.round(
            (currentSegmentIndex / (activeDocument.segments.length - 1)) * 100
          )
        )
      : 100;

  const activeVoiceLabel =
    preferences.audioEngine === "kokoro"
      ? getKokoroVoiceProfile(preferences.kokoroVoice).name
      : preferences.audioEngine === "browser"
      ? "Device"
      : preferences.voice;

  const hasChapters = activeDocument.bookmarks.some((b) => b.source !== "user");

  const handleQuickBookmark = async () => {
    await addUserBookmark();
    setJustBookmarked(true);
    window.setTimeout(() => setJustBookmarked(false), 1800);
  };

  const renderStatusBanners = (compact: boolean) => (
    <>
      {/* Active WAV audio export progress bar */}
      {audioExport && (
        <div
          className={`bg-[#F4F8F7] dark:bg-[#122222] border-b border-[#D5E6E4] dark:border-[#1E3B39] ${
            compact ? "px-3 py-1.5" : "px-4 py-2"
          }`}
        >
          <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3 text-xs text-[#0F524C] dark:text-[#99E6DC]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span className="truncate">
                WAV · <strong className="font-medium">{audioExport.scopeLabel}</strong>
              </span>
              <span className="font-mono tabular-nums shrink-0">
                {audioExport.completed}/{audioExport.total}
              </span>
              {!compact && (
                <div className="hidden sm:block w-32 h-1.5 bg-[#D5E6E4] dark:bg-[#1E3B39] rounded-full overflow-hidden shrink-0">
                  <div
                    className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (audioExport.completed / Math.max(1, audioExport.total)) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={cancelAudioExport}
              className="text-xs font-medium underline hover:opacity-80 whitespace-nowrap shrink-0 cursor-pointer py-1"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Kokoro first-time model download progress bar */}
      {kokoroStatus.state === "loading" && (
        <div
          className={`bg-[#F4F8F7] dark:bg-[#122222] border-b border-[#D5E6E4] dark:border-[#1E3B39] ${
            compact ? "px-3 py-1.5" : "px-4 py-2"
          }`}
        >
          <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3 text-xs text-[#0F524C] dark:text-[#99E6DC]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span className="truncate">
                {kokoroStatus.detail || "Preparing Kokoro local neural voice…"}
              </span>
              <span className="font-mono tabular-nums shrink-0">
                {kokoroStatus.progress}%
              </span>
              {!compact && (
                <div className="hidden sm:block w-32 h-1.5 bg-[#D5E6E4] dark:bg-[#1E3B39] rounded-full overflow-hidden shrink-0">
                  <div
                    className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-200"
                    style={{ width: `${kokoroStatus.progress}%` }}
                  />
                </div>
              )}
            </div>
            {!compact && (
              <span className="hidden md:inline text-[11px] opacity-80 whitespace-nowrap shrink-0">
                Cached locally after first load
              </span>
            )}
          </div>
        </div>
      )}

      {/* Inline error bar if TTS failed */}
      {playbackError && (
        <div
          className={`bg-[#FEF2F2] dark:bg-[#2B1517] border-b border-[#FECACA] dark:border-[#5C2327] ${
            compact ? "px-3 py-2" : "px-4 py-2"
          }`}
        >
          <div className="max-w-[1400px] mx-auto flex items-start sm:items-center justify-between gap-2 sm:gap-4 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
              <span className="font-medium leading-snug">{playbackError}</span>
              <button
                type="button"
                onClick={() => {
                  clearPlaybackError();
                  togglePlayPause();
                }}
                className="underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
              {preferences.audioEngine === "neural" && (
                <button
                  type="button"
                  onClick={switchToKokoroAndPlay}
                  className="underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Use Kokoro Local
                </button>
              )}
              {preferences.audioEngine !== "browser" && (
                <button
                  type="button"
                  onClick={switchToOfflineVoiceAndPlay}
                  className="underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Device Offline
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={clearPlaybackError}
              aria-label="Dismiss audio message"
              className="p-1.5 -mr-1 hover:opacity-75 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      {/* ================= DESKTOP / TABLET PERSISTENT DOCK (md+) ================= */}
      <div
        ref={popoverContainerRef}
        className="hidden md:block fixed bottom-0 inset-x-0 z-40 bg-white/98 dark:bg-[#151A21]/98 backdrop-blur-md border-t border-[#E6E6E2] dark:border-[#262D38]"
      >
        {/* Document-level hairline progress indicator */}
        <div className="h-[2px] w-full bg-[#ECECE8] dark:bg-[#232A35]">
          <div
            className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-300"
            style={{ width: `${docProgressPct}%` }}
          />
        </div>

        {renderStatusBanners(false)}

        <div className="max-w-[1400px] mx-auto px-6 py-3 flex items-center justify-between gap-6">
          {/* Left: Active Document Context (Click to jump to Reader) */}
          <button
            type="button"
            onClick={() => {
              if (activeScreen !== "reader") setActiveScreen("reader");
            }}
            className="flex items-center gap-3 min-w-0 w-[270px] lg:w-[320px] text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-md"
          >
            <div className="w-9 h-12 rounded-[4px] overflow-hidden bg-[#ECECE8] dark:bg-[#1E242E] border border-[#E2E2DD] dark:border-[#2C3442] shrink-0">
              {activeDocument.coverUrl ? (
                <img
                  src={activeDocument.coverUrl}
                  alt={activeDocument.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[#5C616B]">
                  PDF
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5] truncate group-hover:text-[#0F766E] dark:group-hover:text-[#2DD4BF] transition-colors">
                {activeDocument.title}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[#5C616B] dark:text-[#98A1B0] truncate">
                <span className="truncate">{chapterTitle}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums shrink-0">
                  p. {currentPage}/{activeDocument.pageCount}
                </span>
              </div>
            </div>
          </button>

          {/* Center: Primary Transport & Scrubber */}
          <div className="flex flex-col items-center gap-1.5 flex-1 max-w-[480px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={previousSegment}
                aria-label="Previous paragraph"
                title="Previous paragraph"
                className="p-2 text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5] rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => skipSeconds(-15)}
                aria-label="Rewind 15 seconds"
                title="Rewind 15s"
                className="inline-flex items-center justify-center p-2 text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5] rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? "Pause narration" : "Play narration"}
                className="w-10 h-10 rounded-full flex items-center justify-center bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#2DD4BF] dark:hover:bg-[#5EEAD4] text-white dark:text-[#0B1414] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F766E]"
              >
                {isBuffering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skipSeconds(15)}
                aria-label="Forward 15 seconds"
                title="Forward 15s"
                className="inline-flex items-center justify-center p-2 text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5] rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={nextSegment}
                aria-label="Next paragraph"
                title="Next paragraph"
                className="p-2 text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5] rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Segment Scrubber */}
            <div className="flex items-center gap-2.5 w-full">
              <span className="text-[11px] font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0] w-9 text-right">
                {formatClock(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={segmentDuration > 0 ? segmentDuration : 1}
                step={0.1}
                value={Math.min(currentTime, segmentDuration || 1)}
                onChange={(e) => seekWithinSegment(Number(e.target.value))}
                aria-label="Seek within current paragraph"
                className="flex-1 h-1 accent-[#0F766E] dark:accent-[#2DD4BF] cursor-pointer"
              />
              <span className="text-[11px] font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0] w-9">
                {segmentDuration > 0 ? formatClock(segmentDuration) : `${docProgressPct}%`}
              </span>
            </div>
          </div>

          {/* Right: Speed, Voice, Bookmark, Download & Sleep Timer */}
          <div className="flex items-center justify-end gap-2 relative w-[270px] lg:w-[320px]">
            {/* Speed Control */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === "speed" ? null : "speed"))
                }
                aria-label="Adjust playback speed"
                className={`px-2.5 py-1.5 rounded-md font-mono text-xs font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  openPopover === "speed" || preferences.playbackRate !== 1
                    ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                    : "text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F1F1EE] dark:hover:bg-[#1E242E]"
                }`}
              >
                {formatSpeed(preferences.playbackRate)}
              </button>

              {openPopover === "speed" && (
                <div className="absolute bottom-full right-0 mb-3 w-64 p-4 rounded-xl bg-white dark:bg-[#1A2029] border border-[#E6E6E2] dark:border-[#2C3442] shadow-lg">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                      Playback Speed
                    </span>
                    <span className="font-mono text-xs font-medium tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                      {formatSpeed(preferences.playbackRate)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    value={preferences.playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    aria-label="Playback speed slider"
                    className="w-full accent-[#0F766E] dark:accent-[#2DD4BF] mb-3 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {SPEED_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPlaybackRate(preset)}
                        className={`py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                          Math.abs(preferences.playbackRate - preset) < 0.01
                            ? "bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#0B1414] font-medium"
                            : "bg-[#F4F4F1] dark:bg-[#232A35] text-[#141517] dark:text-[#D5DAE2] hover:bg-[#EAEAE5] dark:hover:bg-[#2D3644]"
                        }`}
                      >
                        {formatSpeed(preset)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Voice Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === "voice" ? null : "voice"))
                }
                aria-label="Select voice"
                title="Voice"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  openPopover === "voice"
                    ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                    : "text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F1F1EE] dark:hover:bg-[#1E242E]"
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{activeVoiceLabel}</span>
              </button>

              {openPopover === "voice" && (
                <div className="absolute bottom-full right-0 mb-3 w-72 p-3 rounded-xl bg-white dark:bg-[#1A2029] border border-[#E6E6E2] dark:border-[#2C3442] shadow-lg max-h-[420px] overflow-y-auto">
                  <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] px-2 py-1 mb-1 flex items-center justify-between">
                    <span>Kokoro Neural (Unlimited)</span>
                    <span className="text-[11px] font-normal text-[#5C616B] dark:text-[#98A1B0]">
                      Local
                    </span>
                  </div>
                  <div className="space-y-0.5 mb-3">
                    {KOKORO_VOICES.map((v) => {
                      const selected =
                        preferences.audioEngine === "kokoro" &&
                        preferences.kokoroVoice === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            updatePreferences({
                              audioEngine: "kokoro",
                              kokoroVoice: v.id,
                            });
                            setOpenPopover(null);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                            selected
                              ? "bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]"
                              : "text-[#141517] dark:text-[#E2E6EC] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35]"
                          }`}
                        >
                          <div>
                            <div className="font-medium">
                              {v.name}{" "}
                              <span className="font-normal text-[11px] opacity-75">
                                · {v.accent === "UK English" ? "UK" : "US"}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#5C616B] dark:text-[#98A1B0]">
                              {v.tone}
                            </div>
                          </div>
                          {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-[#EFEFEB] dark:border-[#252D3A]">
                    <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] px-2 py-1 mb-1">
                      Cloud Studio Voice
                    </div>
                    <div className="space-y-0.5">
                      {NATURAL_VOICES.map((v) => {
                        const selected =
                          preferences.audioEngine === "neural" &&
                          preferences.voice === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              updatePreferences({ audioEngine: "neural", voice: v.id });
                              setOpenPopover(null);
                            }}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                              selected
                                ? "bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]"
                                : "text-[#141517] dark:text-[#E2E6EC] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35]"
                            }`}
                          >
                            <div>
                              <div className="font-medium">{v.name}</div>
                              <div className="text-[11px] text-[#5C616B] dark:text-[#98A1B0]">
                                {v.tone}
                              </div>
                            </div>
                            {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Bookmark Current Spot */}
            <button
              type="button"
              onClick={handleQuickBookmark}
              aria-label="Bookmark current listening spot"
              title="Bookmark current spot"
              className={`p-2 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                justBookmarked
                  ? "text-[#0F766E] dark:text-[#2DD4BF] bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15"
                  : "text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F1F1EE] dark:hover:bg-[#1E242E]"
              }`}
            >
              {justBookmarked ? (
                <Check className="w-4 h-4" />
              ) : (
                <BookmarkPlus className="w-4 h-4" />
              )}
            </button>

            {/* Quick Download Menu (opens upward from bottom dock) */}
            <DownloadMenu
              document={activeDocument}
              variant="icon"
              align="right"
              direction="up"
              showChapterAudio
            />

            {/* Sleep Timer */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === "sleep" ? null : "sleep"))
                }
                aria-label="Sleep timer"
                title="Sleep timer"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  sleepTimer.mode !== "off"
                    ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                    : "text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F1F1EE] dark:hover:bg-[#1E242E]"
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                {sleepTimer.mode === "minutes" && (
                  <span>{formatClock(sleepTimer.remainingSeconds)}</span>
                )}
                {sleepTimer.mode === "chapter" && <span>Ch.</span>}
              </button>

              {openPopover === "sleep" && (
                <div className="absolute bottom-full right-0 mb-3 w-52 p-2.5 rounded-xl bg-white dark:bg-[#1A2029] border border-[#E6E6E2] dark:border-[#2C3442] shadow-lg">
                  <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] px-2 py-1 mb-1">
                    Sleep Timer
                  </div>
                  {[
                    { label: "Off", action: () => setSleepTimer("off"), active: sleepTimer.mode === "off" },
                    { label: "10 minutes", action: () => setSleepTimer("minutes", 10), active: false },
                    { label: "15 minutes", action: () => setSleepTimer("minutes", 15), active: false },
                    { label: "30 minutes", action: () => setSleepTimer("minutes", 30), active: false },
                    { label: "60 minutes", action: () => setSleepTimer("minutes", 60), active: false },
                    { label: "End of Chapter", action: () => setSleepTimer("chapter"), active: sleepTimer.mode === "chapter" },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        opt.action();
                        setOpenPopover(null);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                        opt.active
                          ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF] font-medium"
                          : "text-[#141517] dark:text-[#E2E6EC] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35]"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {opt.active && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================= IPHONE MINI PLAYER BAR (< md) ================= */}
      <div
        className="md:hidden fixed inset-x-0 z-40 bg-white/98 dark:bg-[#151A21]/98 backdrop-blur-md border-t border-[#E6E6E2] dark:border-[#262D38] shadow-[0_-2px_10px_rgba(0,0,0,0.04)]"
        style={{ bottom: "calc(56px + env(safe-area-inset-bottom, 0px))" }}
      >
        {/* Document progress hairline */}
        <div className="h-[2px] w-full bg-[#ECECE8] dark:bg-[#232A35]">
          <div
            className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-300"
            style={{ width: `${docProgressPct}%` }}
          />
        </div>

        {renderStatusBanners(true)}

        <div className="h-14 px-3 flex items-center justify-between gap-2">
          {/* Tap area opens full iPhone Now Playing sheet */}
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            aria-label="Open full audio player controls"
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-1 active:opacity-75 cursor-pointer"
          >
            <div className="w-8 h-10 rounded-[4px] overflow-hidden bg-[#ECECE8] dark:bg-[#1E242E] border border-[#E2E2DD] dark:border-[#2C3442] shrink-0">
              {activeDocument.coverUrl ? (
                <img
                  src={activeDocument.coverUrl}
                  alt={activeDocument.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-[#5C616B]">
                  PDF
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] truncate">
                {activeDocument.title}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#5C616B] dark:text-[#98A1B0] truncate">
                <span className="truncate">{chapterTitle}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums shrink-0">
                  p. {currentPage}
                </span>
              </div>
            </div>
            <ChevronUp
              className="w-4 h-4 text-[#7C828D] dark:text-[#8E98A8] shrink-0"
              aria-hidden="true"
            />
          </button>

          {/* Compact thumb controls */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? "Pause narration" : "Play narration"}
              className="w-11 h-11 rounded-full flex items-center justify-center bg-[#0F766E] active:bg-[#0D655E] dark:bg-[#2DD4BF] text-white dark:text-[#0B1414] transition-colors cursor-pointer"
            >
              {isBuffering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={nextSegment}
              aria-label="Next paragraph"
              className="w-10 h-11 rounded-full flex items-center justify-center text-[#5C616B] dark:text-[#98A1B0] active:bg-[#F1F1EE] dark:active:bg-[#232A35] cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ================= IPHONE FULL NOW PLAYING BOTTOM SHEET (< md) ================= */}
      {mobileSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Now Playing Controls"
          className="md:hidden fixed inset-0 z-[60] flex flex-col justify-end"
        >
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setMobileSheetOpen(false)}
          />

          <div className="relative z-10 bg-white dark:bg-[#151A21] rounded-t-3xl border-t border-[#E6E6E2] dark:border-[#262D38] shadow-2xl max-h-[90dvh] flex flex-col pb-safe">
            {/* Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#D8D8D2] dark:bg-[#323B49]" />
            </div>

            {/* Sheet Header */}
            <div className="px-5 py-2 flex items-center justify-between gap-3 border-b border-[#EFEFEB] dark:border-[#232A35] shrink-0">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#6E747F] dark:text-[#8E98A8]">
                Now Playing
              </span>
              <div className="flex items-center gap-1">
                {activeScreen !== "reader" && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveScreen("reader");
                      setMobileSheetOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Reader</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close Now Playing sheet"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-full text-[#5C616B] dark:text-[#98A1B0]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Sheet Content */}
            <div className="overflow-y-auto px-5 py-5 space-y-5">
              {/* Active Book Summary */}
              <div className="flex items-center gap-4">
                <div className="w-14 h-[74px] rounded-lg overflow-hidden bg-[#ECECE8] dark:bg-[#1E242E] border border-[#E2E2DD] dark:border-[#2C3442] shrink-0">
                  {activeDocument.coverUrl ? (
                    <img
                      src={activeDocument.coverUrl}
                      alt={activeDocument.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs font-mono text-[#5C616B]">
                      PDF
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5] leading-snug line-clamp-2">
                    {activeDocument.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C616B] dark:text-[#98A1B0] truncate">
                    {chapterTitle}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#6E747F] dark:text-[#8E98A8]">
                    <span>
                      Page {currentPage} of {activeDocument.pageCount}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{docProgressPct}%</span>
                  </div>
                </div>
              </div>

              {/* Scrubber */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={segmentDuration > 0 ? segmentDuration : 1}
                  step={0.1}
                  value={Math.min(currentTime, segmentDuration || 1)}
                  onChange={(e) => seekWithinSegment(Number(e.target.value))}
                  aria-label="Seek within current paragraph"
                  className="w-full accent-[#0F766E] dark:accent-[#2DD4BF] cursor-pointer"
                />
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0]">
                  <span>{formatClock(currentTime)}</span>
                  <span>
                    {segmentDuration > 0
                      ? formatClock(segmentDuration)
                      : `${docProgressPct}%`}
                  </span>
                </div>
              </div>

              {/* Primary 5-Button Transport */}
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={previousSegment}
                  aria-label="Previous paragraph"
                  className="w-12 h-12 rounded-full flex items-center justify-center text-[#5C616B] dark:text-[#98A1B0] active:bg-[#F1F1EE] dark:active:bg-[#232A35]"
                >
                  <SkipBack className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => skipSeconds(-15)}
                  aria-label="Rewind 15 seconds"
                  className="w-12 h-12 rounded-full flex flex-col items-center justify-center text-[#5C616B] dark:text-[#98A1B0] active:bg-[#F1F1EE] dark:active:bg-[#232A35]"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span className="text-[9px] font-mono leading-none mt-0.5">15s</span>
                </button>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? "Pause narration" : "Play narration"}
                  className="w-16 h-16 rounded-full flex items-center justify-center bg-[#0F766E] active:bg-[#0D655E] dark:bg-[#2DD4BF] text-white dark:text-[#0B1414] shadow-md"
                >
                  {isBuffering ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => skipSeconds(15)}
                  aria-label="Forward 15 seconds"
                  className="w-12 h-12 rounded-full flex flex-col items-center justify-center text-[#5C616B] dark:text-[#98A1B0] active:bg-[#F1F1EE] dark:active:bg-[#232A35]"
                >
                  <RotateCw className="w-5 h-5" />
                  <span className="text-[9px] font-mono leading-none mt-0.5">15s</span>
                </button>
                <button
                  type="button"
                  onClick={nextSegment}
                  aria-label="Next paragraph"
                  className="w-12 h-12 rounded-full flex items-center justify-center text-[#5C616B] dark:text-[#98A1B0] active:bg-[#F1F1EE] dark:active:bg-[#232A35]"
                >
                  <SkipForward className="w-5 h-5" />
                </button>
              </div>

              {/* 5 Action Triggers Grid */}
              <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-[#EFEFEB] dark:border-[#232A35]">
                <button
                  type="button"
                  onClick={() =>
                    setMobilePanel((p) => (p === "speed" ? null : "speed"))
                  }
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-medium transition-colors ${
                    mobilePanel === "speed" || preferences.playbackRate !== 1
                      ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                      : "bg-[#F4F4F1] dark:bg-[#1E242E] text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    {formatSpeed(preferences.playbackRate)}
                  </span>
                  <span>Speed</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMobilePanel((p) => (p === "voice" ? null : "voice"))
                  }
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl text-[11px] font-medium transition-colors ${
                    mobilePanel === "voice"
                      ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                      : "bg-[#F4F4F1] dark:bg-[#1E242E] text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span className="truncate max-w-full">{activeVoiceLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={handleQuickBookmark}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-medium transition-colors ${
                    justBookmarked
                      ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                      : "bg-[#F4F4F1] dark:bg-[#1E242E] text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  {justBookmarked ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <BookmarkPlus className="w-4 h-4" />
                  )}
                  <span>{justBookmarked ? "Saved" : "Mark"}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMobilePanel((p) => (p === "sleep" ? null : "sleep"))
                  }
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-medium transition-colors ${
                    mobilePanel === "sleep" || sleepTimer.mode !== "off"
                      ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                      : "bg-[#F4F4F1] dark:bg-[#1E242E] text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  <Moon className="w-4 h-4" />
                  <span className="truncate">
                    {sleepTimer.mode === "minutes"
                      ? formatClock(sleepTimer.remainingSeconds)
                      : sleepTimer.mode === "chapter"
                      ? "Ch."
                      : "Sleep"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMobilePanel((p) => (p === "download" ? null : "download"))
                  }
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl text-[11px] font-medium transition-colors ${
                    mobilePanel === "download"
                      ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                      : "bg-[#F4F4F1] dark:bg-[#1E242E] text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  <Download className="w-4 h-4" />
                  <span>Save</span>
                </button>
              </div>

              {/* Inline Sub-panel: Speed */}
              {mobilePanel === "speed" && (
                <div className="p-4 rounded-2xl bg-[#F8F8F6] dark:bg-[#1B212B] border border-[#E6E6E2] dark:border-[#2C3442] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                      Playback Speed
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                      {formatSpeed(preferences.playbackRate)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    value={preferences.playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    aria-label="Playback speed slider"
                    className="w-full accent-[#0F766E] dark:accent-[#2DD4BF]"
                  />
                  <div className="grid grid-cols-4 gap-2">
                    {SPEED_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPlaybackRate(preset)}
                        className={`min-h-[42px] text-xs font-mono tabular-nums rounded-lg transition-colors ${
                          Math.abs(preferences.playbackRate - preset) < 0.01
                            ? "bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#0B1414] font-semibold"
                            : "bg-white dark:bg-[#232A35] text-[#141517] dark:text-[#D5DAE2] border border-[#E6E6E2] dark:border-[#2C3442]"
                        }`}
                      >
                        {formatSpeed(preset)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Inline Sub-panel: Voice */}
              {mobilePanel === "voice" && (
                <div className="p-3 rounded-2xl bg-[#F8F8F6] dark:bg-[#1B212B] border border-[#E6E6E2] dark:border-[#2C3442] space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] px-2 py-1 flex items-center justify-between">
                      <span>Kokoro Neural (Unlimited)</span>
                      <span className="text-[11px] font-normal text-[#5C616B] dark:text-[#98A1B0]">
                        Local
                      </span>
                    </div>
                    <div className="space-y-1 mt-1">
                      {KOKORO_VOICES.map((v) => {
                        const selected =
                          preferences.audioEngine === "kokoro" &&
                          preferences.kokoroVoice === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() =>
                              updatePreferences({
                                audioEngine: "kokoro",
                                kokoroVoice: v.id,
                              })
                            }
                            className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[46px] rounded-xl text-left text-xs transition-colors ${
                              selected
                                ? "bg-[#0F766E]/12 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]"
                                : "bg-white dark:bg-[#151A21] text-[#141517] dark:text-[#E2E6EC]"
                            }`}
                          >
                            <div>
                              <div className="font-semibold">
                                {v.name}{" "}
                                <span className="font-normal opacity-75">
                                  · {v.accent === "UK English" ? "UK" : "US"}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#5C616B] dark:text-[#98A1B0]">
                                {v.tone}
                              </div>
                            </div>
                            {selected && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E6E6E2] dark:border-[#2A3240]">
                    <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] px-2 py-1">
                      Cloud Studio & Device Offline
                    </div>
                    <div className="space-y-1 mt-1">
                      {NATURAL_VOICES.map((v) => {
                        const selected =
                          preferences.audioEngine === "neural" &&
                          preferences.voice === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() =>
                              updatePreferences({ audioEngine: "neural", voice: v.id })
                            }
                            className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[46px] rounded-xl text-left text-xs transition-colors ${
                              selected
                                ? "bg-[#0F766E]/12 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]"
                                : "bg-white dark:bg-[#151A21] text-[#141517] dark:text-[#E2E6EC]"
                            }`}
                          >
                            <div>
                              <div className="font-semibold">{v.name}</div>
                              <div className="text-[11px] text-[#5C616B] dark:text-[#98A1B0]">
                                {v.tone}
                              </div>
                            </div>
                            {selected && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => updatePreferences({ audioEngine: "browser" })}
                        className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[46px] rounded-xl text-left text-xs transition-colors ${
                          preferences.audioEngine === "browser"
                            ? "bg-[#0F766E]/12 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]"
                            : "bg-white dark:bg-[#151A21] text-[#141517] dark:text-[#E2E6EC]"
                        }`}
                      >
                        <div>
                          <div className="font-semibold">Device Offline Voice</div>
                          <div className="text-[11px] text-[#5C616B] dark:text-[#98A1B0]">
                            Built-in iOS speech synthesizer
                          </div>
                        </div>
                        {preferences.audioEngine === "browser" && (
                          <Check className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Inline Sub-panel: Sleep Timer */}
              {mobilePanel === "sleep" && (
                <div className="p-3 rounded-2xl bg-[#F8F8F6] dark:bg-[#1B212B] border border-[#E6E6E2] dark:border-[#2C3442] space-y-1.5">
                  <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5] px-2 py-1">
                    Sleep Timer
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: "Off", action: () => setSleepTimer("off"), active: sleepTimer.mode === "off" },
                      { label: "10 minutes", action: () => setSleepTimer("minutes", 10), active: false },
                      { label: "15 minutes", action: () => setSleepTimer("minutes", 15), active: false },
                      { label: "30 minutes", action: () => setSleepTimer("minutes", 30), active: false },
                      { label: "60 minutes", action: () => setSleepTimer("minutes", 60), active: false },
                      { label: "End of Chapter", action: () => setSleepTimer("chapter"), active: sleepTimer.mode === "chapter" },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          opt.action();
                          setMobilePanel(null);
                        }}
                        className={`min-h-[44px] px-3 rounded-xl text-xs font-medium flex items-center justify-between transition-colors ${
                          opt.active
                            ? "bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#0B1414]"
                            : "bg-white dark:bg-[#151A21] text-[#141517] dark:text-[#E2E6EC]"
                        }`}
                      >
                        <span>{opt.label}</span>
                        {opt.active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Inline Sub-panel: Download */}
              {mobilePanel === "download" && (
                <div className="p-2.5 rounded-2xl bg-[#F8F8F6] dark:bg-[#1B212B] border border-[#E6E6E2] dark:border-[#2C3442] space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      downloadDocumentPdf(activeDocument);
                      setMobileSheetOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-3 min-h-[48px] rounded-xl bg-white dark:bg-[#151A21] text-left"
                  >
                    <FileText className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                        Document PDF (.pdf)
                      </div>
                      <div className="text-[11px] text-[#6E747F] dark:text-[#8E98A8]">
                        {activeDocument.hasRawPdf ? "Original uploaded file" : "Formatted archival PDF"}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(audioExport)}
                    onClick={() => {
                      exportDocumentAudio(activeDocument, "full");
                      setMobileSheetOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-3 min-h-[48px] rounded-xl bg-white dark:bg-[#151A21] text-left disabled:opacity-50"
                  >
                    <FileAudio className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                        Full Audiobook (.wav)
                      </div>
                      <div className="text-[11px] text-[#6E747F] dark:text-[#8E98A8]">
                        All {activeDocument.segments.length} segments
                      </div>
                    </div>
                  </button>
                  {hasChapters && (
                    <button
                      type="button"
                      disabled={Boolean(audioExport)}
                      onClick={() => {
                        exportDocumentAudio(activeDocument, "chapter");
                        setMobileSheetOpen(false);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-3 min-h-[48px] rounded-xl bg-white dark:bg-[#151A21] text-left disabled:opacity-50"
                    >
                      <FileAudio className="w-4 h-4 text-[#5C616B] dark:text-[#98A1B0] shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                          Current Chapter (.wav)
                        </div>
                        <div className="text-[11px] text-[#6E747F] dark:text-[#8E98A8]">
                          Active section audio only
                        </div>
                      </div>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      downloadDocumentTranscript(activeDocument);
                      setMobileSheetOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-3 py-3 min-h-[48px] rounded-xl bg-white dark:bg-[#151A21] text-left"
                  >
                    <FileType className="w-4 h-4 text-[#5C616B] dark:text-[#98A1B0] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                        Clean Transcript (.txt)
                      </div>
                      <div className="text-[11px] text-[#6E747F] dark:text-[#8E98A8]">
                        Extracted text with contents & pages
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

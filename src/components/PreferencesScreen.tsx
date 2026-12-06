import React, { useEffect, useState } from "react";
import {
  Check,
  Loader2,
  Moon,
  Play,
  Square,
  Sun,
  Trash2,
} from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { formatSpeed } from "../lib/format";
import {
  KOKORO_VOICES,
  NARRATION_STYLES,
  NATURAL_VOICES,
  SPEED_PRESETS,
} from "../lib/voices";
import type { KokoroDevicePreference } from "../types";

export function PreferencesScreen() {
  const {
    preferences,
    updatePreferences,
    setPlaybackRate,
    previewingVoiceId,
    previewVoice,
    previewKokoroVoice,
    stopPreview,
    kokoroStatus,
    warmupKokoroEngine,
    wakeLockActive,
    storageStats,
    purgeAudioCache,
  } = useAudioPlayer();

  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [cacheCleared, setCacheCleared] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      setBrowserVoices(window.speechSynthesis.getVoices());
    };
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
    };
  }, []);

  const mediaSessionSupported =
    typeof navigator !== "undefined" && "mediaSession" in navigator;
  const wakeLockSupported =
    typeof navigator !== "undefined" && "wakeLock" in navigator;

  const handlePurgeCache = async () => {
    await purgeAudioCache();
    setCacheCleared(true);
    window.setTimeout(() => setCacheCleared(false), 2000);
  };

  return (
    <main className="max-w-[960px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-44 md:pb-32 space-y-8 sm:space-y-10">
      <header className="pb-5 sm:pb-6 border-b border-[#E6E6E2] dark:border-[#232A35]">
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#141517] dark:text-[#F1F3F5]">
          Voice & Playback Preferences
        </h1>
        <p className="mt-1.5 text-sm text-[#5C616B] dark:text-[#98A1B0]">
          All settings save automatically and persist across restarts and documents.
        </p>
      </header>

      {/* 1. Audio Engine & Natural Voices */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
              Natural Voice Studio
            </h2>
            <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5">
              Choose a voice engine and preview narrators at your chosen speed.
            </p>
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg w-full sm:w-auto">
            <button
              type="button"
              onClick={() => updatePreferences({ audioEngine: "kokoro" })}
              className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                preferences.audioEngine === "kokoro"
                  ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                  : "text-[#5C616B] dark:text-[#98A1B0]"
              }`}
            >
              Kokoro Local
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ audioEngine: "neural" })}
              className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                preferences.audioEngine === "neural"
                  ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                  : "text-[#5C616B] dark:text-[#98A1B0]"
              }`}
            >
              Cloud Studio
            </button>
            <button
              type="button"
              onClick={() => updatePreferences({ audioEngine: "browser" })}
              className={`min-h-[38px] sm:min-h-0 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                preferences.audioEngine === "browser"
                  ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                  : "text-[#5C616B] dark:text-[#98A1B0]"
              }`}
            >
              Device Offline
            </button>
          </div>
        </div>

        {preferences.audioEngine === "kokoro" ? (
          <div className="space-y-6">
            {/* Kokoro Local Engine Info & Runtime */}
            <div className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5]">
                  Kokoro-82M On-Device Neural Speech
                </div>
                <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] leading-relaxed">
                  Unlimited, offline neural narration with no rate limits or daily quotas. Downloads once to browser storage and streams standard WAV audio for screen-off playback and audiobook downloads.
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C616B] dark:text-[#98A1B0]">
                  <span>
                    Model:{" "}
                    <strong className="font-medium text-[#141517] dark:text-[#F1F3F5]">
                      {kokoroStatus.state === "ready"
                        ? `Loaded (${kokoroStatus.device?.toUpperCase() ?? "Local"})`
                        : kokoroStatus.state === "loading"
                        ? `${kokoroStatus.detail || "Downloading"} (${kokoroStatus.progress}%)`
                        : kokoroStatus.state === "error"
                        ? "Error — tap Play or Preload to retry"
                        : "Downloads on first Play"}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:items-end gap-2.5 sm:gap-2 shrink-0">
                <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg w-full sm:w-auto">
                  {(
                    [
                      { id: "auto", label: "Auto" },
                      { id: "wasm", label: "WASM" },
                      { id: "webgpu", label: "WebGPU" },
                    ] as Array<{ id: KokoroDevicePreference; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePreferences({ kokoroDevice: opt.id })}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        preferences.kokoroDevice === opt.id
                          ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                          : "text-[#5C616B] dark:text-[#98A1B0]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {kokoroStatus.state !== "ready" && (
                  <button
                    type="button"
                    disabled={kokoroStatus.state === "loading"}
                    onClick={() => warmupKokoroEngine()}
                    className="inline-flex items-center justify-center sm:justify-end gap-1.5 min-h-[36px] sm:min-h-0 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline disabled:opacity-60 cursor-pointer"
                  >
                    {kokoroStatus.state === "loading" ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span className="font-mono tabular-nums">
                          Loading {kokoroStatus.progress}%
                        </span>
                      </>
                    ) : (
                      <span>Preload model now</span>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Kokoro Voice Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {KOKORO_VOICES.map((v) => {
                const isSelected = preferences.kokoroVoice === v.id;
                const isPreviewing = previewingVoiceId === v.id;
                return (
                  <div
                    key={v.id}
                    className={`p-4 rounded-xl bg-white dark:bg-[#151A21] border transition-colors flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "border-[#0F766E] dark:border-[#2DD4BF]"
                        : "border-[#E6E6E2] dark:border-[#262D38]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => updatePreferences({ kokoroVoice: v.id })}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5]">
                            {v.name}
                          </span>
                          <span className="text-xs text-[#6E747F] dark:text-[#8E98A8]">
                            · {v.accent} · {v.tone}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-[#5C616B] dark:text-[#98A1B0] leading-relaxed">
                          {v.description}
                        </p>
                      </button>
                      {isSelected && (
                        <Check className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#EFEFEB] dark:border-[#202631]">
                      <button
                        type="button"
                        onClick={() => updatePreferences({ kokoroVoice: v.id })}
                        className="min-h-[38px] sm:min-h-0 px-1 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline cursor-pointer"
                      >
                        {isSelected ? "Active voice" : "Select voice"}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          isPreviewing ? stopPreview() : previewKokoroVoice(v.id)
                        }
                        className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[#141517] dark:text-[#E2E6EC] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342] rounded-lg sm:rounded-md transition-colors cursor-pointer"
                      >
                        {isPreviewing ? (
                          <>
                            <Square className="w-3 h-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3 fill-current" />
                            <span>Preview</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : preferences.audioEngine === "neural" ? (
          <div className="space-y-6">
            {/* Voice Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {NATURAL_VOICES.map((v) => {
                const isSelected = preferences.voice === v.id;
                const isPreviewing = previewingVoiceId === v.id;
                return (
                  <div
                    key={v.id}
                    className={`p-4 rounded-xl bg-white dark:bg-[#151A21] border transition-colors flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "border-[#0F766E] dark:border-[#2DD4BF]"
                        : "border-[#E6E6E2] dark:border-[#262D38]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => updatePreferences({ voice: v.id })}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5]">
                            {v.name}
                          </span>
                          <span className="text-xs text-[#6E747F] dark:text-[#8E98A8]">
                            · {v.tone}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-[#5C616B] dark:text-[#98A1B0] leading-relaxed">
                          {v.description}
                        </p>
                      </button>
                      {isSelected && (
                        <Check className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#EFEFEB] dark:border-[#202631]">
                      <button
                        type="button"
                        onClick={() => updatePreferences({ voice: v.id })}
                        className="min-h-[38px] sm:min-h-0 px-1 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline cursor-pointer"
                      >
                        {isSelected ? "Active voice" : "Select voice"}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          isPreviewing ? stopPreview() : previewVoice(v.id)
                        }
                        className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[#141517] dark:text-[#E2E6EC] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342] rounded-lg sm:rounded-md transition-colors cursor-pointer"
                      >
                        {isPreviewing ? (
                          <>
                            <Square className="w-3 h-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3 fill-current" />
                            <span>Preview</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Narration Style */}
            <div className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-5">
              <div className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5] mb-3">
                Reading Style & Cadence
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {NARRATION_STYLES.map((style) => {
                  const selected = preferences.narrationStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() =>
                        updatePreferences({ narrationStyle: style.id })
                      }
                      className={`p-3.5 sm:p-3 rounded-lg text-left border transition-colors cursor-pointer ${
                        selected
                          ? "border-[#0F766E] dark:border-[#2DD4BF] bg-[#0F766E]/[0.05] dark:bg-[#2DD4BF]/[0.08]"
                          : "border-[#E6E6E2] dark:border-[#262D38] hover:border-[#C9C9C2] dark:hover:border-[#3A4454]"
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
                        {style.label}
                      </div>
                      <div className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5">
                        {style.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-5 space-y-3">
            <label
              htmlFor="browser-voice-select"
              className="block text-sm font-medium text-[#141517] dark:text-[#F1F3F5]"
            >
              System Offline Voice
            </label>
            <select
              id="browser-voice-select"
              value={preferences.browserVoiceUri}
              onChange={(e) =>
                updatePreferences({ browserVoiceUri: e.target.value })
              }
              className="w-full px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm bg-[#F8F8F6] dark:bg-[#10141A] border border-[#E6E6E2] dark:border-[#262D38] rounded-lg text-[#141517] dark:text-[#F1F3F5]"
            >
              <option value="">System Default Voice</option>
              {browserVoices.map((bv) => (
                <option key={bv.voiceURI} value={bv.voiceURI}>
                  {bv.name} ({bv.lang})
                </option>
              ))}
            </select>
            <p className="text-xs text-[#5C616B] dark:text-[#98A1B0]">
              Note: For the most reliable screen-off and lock-screen playback on
              iPhone and mobile devices, Kokoro Local or Cloud Studio is recommended
              because they stream standard WAV audio through the OS media
              pipeline.
            </p>
          </div>
        )}
      </section>

      {/* 2. Default Playback Speed */}
      <section className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5]">
              Playback Speed
            </h2>
            <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5">
              Changes speed instantaneously without altering voice pitch.
            </p>
          </div>
          <span className="font-mono text-lg font-medium tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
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
          aria-label="Default playback speed"
          className="w-full accent-[#0F766E] dark:accent-[#2DD4BF] cursor-pointer"
        />

        <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
          {SPEED_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setPlaybackRate(preset)}
              className={`min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg sm:rounded-md transition-colors cursor-pointer ${
                Math.abs(preferences.playbackRate - preset) < 0.01
                  ? "bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#0B1414] font-medium"
                  : "bg-[#F4F4F1] dark:bg-[#222934] text-[#141517] dark:text-[#D5DAE2] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342]"
              }`}
            >
              {formatSpeed(preset)}
            </button>
          ))}
        </div>
      </section>

      {/* 3. Uninterrupted & Screen-Off Listening */}
      <section className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl divide-y divide-[#EFEFEB] dark:divide-[#202631]">
        <div className="p-4 sm:p-6">
          <h2 className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5]">
            Continuous & Screen-Off Playback
          </h2>
          <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-1 leading-relaxed">
            FolioVoice plays standard audio tracks with background prefetching
            and native OS lock-screen controls so audio continues seamlessly
            across screens and when your display turns off.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C616B] dark:text-[#98A1B0]">
            <span>
              Lock-Screen Controls:{" "}
              <strong className="font-medium text-[#141517] dark:text-[#F1F3F5]">
                {mediaSessionSupported ? "Active" : "Browser Unsupported"}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Background Prefetch:{" "}
              <strong className="font-medium text-[#141517] dark:text-[#F1F3F5]">
                Next segment lookahead
              </strong>
            </span>
            {wakeLockActive && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Screen Wake Lock:{" "}
                  <strong className="font-medium text-[#0F766E] dark:text-[#2DD4BF]">
                    Engaged
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <label className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-[#141517] dark:text-[#F1F3F5]">
              Keep Screen Awake While Reading
            </div>
            <div className="text-xs text-[#5C616B] dark:text-[#98A1B0]">
              {wakeLockSupported
                ? "Prevents display dimming while following along visually. Turn off to let the screen sleep while audio keeps playing."
                : "Screen Wake Lock is not available in this browser; background audio still plays normally."}
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!wakeLockSupported}
            checked={preferences.keepScreenAwake}
            onChange={(e) =>
              updatePreferences({ keepScreenAwake: e.target.checked })
            }
            className="w-5 h-5 sm:w-4 sm:h-4 accent-[#0F766E] dark:accent-[#2DD4BF] shrink-0 cursor-pointer"
          />
        </label>

        <label className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-[#141517] dark:text-[#F1F3F5]">
              Auto-Scroll to Spoken Paragraph
            </div>
            <div className="text-xs text-[#5C616B] dark:text-[#98A1B0]">
              Keeps the currently spoken text centered inside the Reader view.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoScroll}
            onChange={(e) =>
              updatePreferences({ autoScroll: e.target.checked })
            }
            className="w-5 h-5 sm:w-4 sm:h-4 accent-[#0F766E] dark:accent-[#2DD4BF] shrink-0 cursor-pointer"
          />
        </label>
      </section>

      {/* 4. Appearance & Reading Typography */}
      <section className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-6 space-y-5 sm:space-y-6">
        <h2 className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5]">
          Appearance & Typography
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-6">
          {/* Theme */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#5C616B] dark:text-[#98A1B0]">
              Color Theme
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg">
              <button
                type="button"
                onClick={() => updatePreferences({ theme: "light" })}
                className={`flex-1 min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  preferences.theme === "light"
                    ? "bg-white text-[#141517] shadow-xs"
                    : "text-[#5C616B] dark:text-[#98A1B0]"
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => updatePreferences({ theme: "dark" })}
                className={`flex-1 min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  preferences.theme === "dark"
                    ? "bg-[#27303F] text-[#F1F3F5] shadow-xs"
                    : "text-[#5C616B] dark:text-[#98A1B0]"
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          {/* Font Size */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#5C616B] dark:text-[#98A1B0]">
              Reader Font Size
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg">
              {(["sm", "md", "lg", "xl"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => updatePreferences({ readerFontSize: sz })}
                  className={`flex-1 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-medium uppercase rounded-md transition-colors cursor-pointer ${
                    preferences.readerFontSize === sz
                      ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                      : "text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Line Spacing */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#5C616B] dark:text-[#98A1B0]">
              Line Spacing
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg">
              {(
                [
                  { id: "compact", label: "Tight" },
                  { id: "relaxed", label: "Normal" },
                  { id: "airy", label: "Airy" },
                ] as const
              ).map((lh) => (
                <button
                  key={lh.id}
                  type="button"
                  onClick={() => updatePreferences({ readerLineHeight: lh.id })}
                  className={`flex-1 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    preferences.readerLineHeight === lh.id
                      ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                      : "text-[#5C616B] dark:text-[#98A1B0]"
                  }`}
                >
                  {lh.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Local Persistent Storage */}
      <section className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#141517] dark:text-[#F1F3F5]">
            Persistent Storage & Audio Cache
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C616B] dark:text-[#98A1B0] font-mono tabular-nums">
            <span>{storageStats.documentCount} documents saved</span>
            <span aria-hidden="true">·</span>
            <span>{storageStats.cachedClipCount} cached speech clips</span>
            <span aria-hidden="true">·</span>
            <span>{storageStats.historyCount} history entries</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePurgeCache}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-medium text-[#141517] dark:text-[#F1F3F5] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {cacheCleared ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#2DD4BF]" />
              <span>Audio Cache Cleared</span>
            </>
          ) : (
            <>
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Audio Cache</span>
            </>
          )}
        </button>
      </section>
    </main>
  );
}

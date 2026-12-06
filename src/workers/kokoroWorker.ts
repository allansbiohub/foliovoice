import { KokoroTTS } from "kokoro-js";
import {
  sanitizeTextForSpeech,
  splitTextIntoSpeechChunks,
} from "../lib/textChunker";
import type { KokoroDevicePreference, KokoroVoiceId } from "../types";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
const SAMPLE_RATE = 24000;

interface InitRequest {
  type: "init";
  id: string;
  devicePref: KokoroDevicePreference;
}

interface GenerateChunkRequest {
  type: "generate-chunk";
  id: string;
  text: string;
  voice: KokoroVoiceId;
  devicePref: KokoroDevicePreference;
}

type WorkerRequest = InitRequest | GenerateChunkRequest;

interface ProgressPayload {
  status?: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

let ttsInstance: KokoroTTS | null = null;
let loadedDevice: "webgpu" | "wasm" | null = null;
let loadingPromise: Promise<KokoroTTS> | null = null;
let webGpuDegraded = false;

function postStatus(
  state: "loading" | "ready" | "error",
  progress: number,
  detail: string,
  device: "webgpu" | "wasm" | null
) {
  self.postMessage({
    type: "status",
    state,
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    detail,
    device,
  });
}

async function detectWebGpuAvailable(): Promise<boolean> {
  if (webGpuDegraded) return false;
  try {
    const nav = self.navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (!nav || !nav.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function loadKokoroEngine(
  devicePref: KokoroDevicePreference
): Promise<KokoroTTS> {
  const effectivePref: KokoroDevicePreference =
    webGpuDegraded && devicePref === "auto" ? "wasm" : devicePref;

  const wantSpecific =
    effectivePref === "wasm" || effectivePref === "webgpu"
      ? effectivePref
      : null;

  if (ttsInstance && (!wantSpecific || loadedDevice === wantSpecific)) {
    return ttsInstance;
  }

  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = (async () => {
    const hasWebGpu =
      effectivePref === "wasm" ? false : await detectWebGpuAvailable();
    const targetDevice: "webgpu" | "wasm" =
      effectivePref === "webgpu"
        ? hasWebGpu
          ? "webgpu"
          : "wasm"
        : effectivePref === "wasm"
        ? "wasm"
        : hasWebGpu
        ? "webgpu"
        : "wasm";

    const tryLoad = async (
      device: "webgpu" | "wasm",
      dtype: "fp32" | "q8"
    ): Promise<KokoroTTS> => {
      const fileBytes = new Map<string, { loaded: number; total: number }>();
      let lastReportedPct = -1;

      postStatus(
        "loading",
        2,
        device === "webgpu"
          ? "Initializing Kokoro neural model (WebGPU)…"
          : "Initializing Kokoro neural model (Compact WASM · ~86 MB)…",
        device
      );

      const instance = await KokoroTTS.from_pretrained(MODEL_ID, {
        dtype,
        device,
        progress_callback: (info: ProgressPayload) => {
          if (!info) return;
          const file = info.file ?? "model";
          if (
            typeof info.loaded === "number" &&
            typeof info.total === "number" &&
            info.total > 0
          ) {
            fileBytes.set(file, { loaded: info.loaded, total: info.total });
            let sumLoaded = 0;
            let sumTotal = 0;
            for (const entry of fileBytes.values()) {
              sumLoaded += entry.loaded;
              sumTotal += entry.total;
            }
            const pct =
              sumTotal > 0
                ? Math.min(99, Math.round((sumLoaded / sumTotal) * 100))
                : 0;
            if (pct !== lastReportedPct) {
              lastReportedPct = pct;
              const mbLoaded = (sumLoaded / (1024 * 1024)).toFixed(1);
              const mbTotal = (sumTotal / (1024 * 1024)).toFixed(0);
              postStatus(
                "loading",
                pct,
                `Downloading Kokoro model · ${mbLoaded} / ${mbTotal} MB (${device.toUpperCase()})`,
                device
              );
            }
          } else if (
            info.status === "progress" &&
            typeof info.progress === "number"
          ) {
            const pct = Math.min(99, Math.round(info.progress));
            if (pct > lastReportedPct) {
              lastReportedPct = pct;
              postStatus(
                "loading",
                pct,
                `Loading Kokoro model (${device.toUpperCase()})…`,
                device
              );
            }
          }
        },
      });

      return instance;
    };

    try {
      const dtype = targetDevice === "webgpu" ? "fp32" : "q8";
      const instance = await tryLoad(targetDevice, dtype);
      ttsInstance = instance;
      loadedDevice = targetDevice;
      postStatus(
        "ready",
        100,
        `Kokoro-82M ready (${targetDevice === "webgpu" ? "WebGPU" : "WASM"})`,
        targetDevice
      );
      return instance;
    } catch (primaryErr) {
      if (targetDevice === "webgpu") {
        console.warn(
          "Kokoro WebGPU initialization failed, falling back to WASM (q8):",
          primaryErr
        );
        webGpuDegraded = true;
        const fallbackInstance = await tryLoad("wasm", "q8");
        ttsInstance = fallbackInstance;
        loadedDevice = "wasm";
        postStatus("ready", 100, "Kokoro-82M ready (WASM)", "wasm");
        return fallbackInstance;
      }
      const msg =
        primaryErr instanceof Error
          ? primaryErr.message
          : "Failed to load Kokoro neural speech model.";
      postStatus("error", 0, msg, null);
      throw primaryErr;
    }
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

/**
 * Encodes one or more Float32Array waveforms into a single 16-bit PCM WAV ArrayBuffer,
 * inserting a subtle natural breath between sub-chunks and at the tail.
 */
function encodeWaveformsToPcm16Wav(
  parts: Float32Array[],
  sampleRate = SAMPLE_RATE
): ArrayBuffer {
  const interGapSamples = Math.floor(sampleRate * 0.05);
  const tailSamples = Math.floor(sampleRate * 0.08);

  const validParts = parts.filter((p) => p && p.length > 0);
  let totalSamples = 0;

  if (validParts.length === 0) {
    totalSamples = Math.floor(sampleRate * 0.2);
  } else {
    for (let i = 0; i < validParts.length; i++) {
      totalSamples += validParts[i].length;
      if (i < validParts.length - 1) {
        totalSamples += interGapSamples;
      }
    }
    totalSamples += tailSamples;
  }

  const dataBytes = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let byteOffset = 44;
  for (let pIdx = 0; pIdx < validParts.length; pIdx++) {
    const samples = validParts[pIdx];
    for (let i = 0; i < samples.length; i++) {
      const raw = samples[i];
      const safe = Number.isFinite(raw) ? raw : 0;
      const clamped = Math.max(-1, Math.min(1, safe));
      const int16 =
        clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
      view.setInt16(byteOffset, int16, true);
      byteOffset += 2;
    }
    if (pIdx < validParts.length - 1) {
      byteOffset += interGapSamples * 2;
    }
  }

  return buffer;
}

/**
 * Generates a complete Float32Array waveform for a single safe chunk,
 * automatically sub-splitting if input length or digit density could approach
 * Kokoro-82M's 510-phoneme limit.
 */
async function synthesizeSafeText(
  engine: KokoroTTS,
  rawText: string,
  voice: KokoroVoiceId
): Promise<{ parts: Float32Array[]; sampleRate: number }> {
  const cleaned = sanitizeTextForSpeech(rawText);
  if (!cleaned || !/[a-zA-Z0-9]/.test(cleaned)) {
    return { parts: [], sampleRate: SAMPLE_RATE };
  }

  // Digits & symbols expand 3-4x in phonemes; tighten cap when digit-heavy
  const digitCount = (cleaned.match(/\d/g) || []).length;
  const maxSafeChars = digitCount >= 12 ? 120 : 180;

  const subParts =
    cleaned.length <= maxSafeChars
      ? [cleaned]
      : splitTextIntoSpeechChunks(cleaned, {
          firstChunkMaxChars: maxSafeChars,
          nextChunkMaxChars: maxSafeChars,
        });

  const waveforms: Float32Array[] = [];
  let sampleRate = SAMPLE_RATE;

  for (const part of subParts) {
    const trimmed = part.trim();
    if (!trimmed || !/[a-zA-Z0-9]/.test(trimmed)) continue;

    const audio = await engine.generate(trimmed, {
      voice,
      speed: 1.0,
    });

    if (audio?.sampling_rate) {
      sampleRate = audio.sampling_rate;
    }
    if (audio?.audio && audio.audio.length > 0) {
      waveforms.push(audio.audio);
    }
  }

  return { parts: waveforms, sampleRate };
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === "init") {
    try {
      await loadKokoroEngine(msg.devicePref);
      self.postMessage({
        type: "init-result",
        id: msg.id,
        success: true,
        device: loadedDevice,
      });
    } catch (err) {
      self.postMessage({
        type: "init-result",
        id: msg.id,
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize Kokoro voice model.",
      });
    }
    return;
  }

  if (msg.type === "generate-chunk") {
    try {
      let engine = await loadKokoroEngine(msg.devicePref);
      const cleaned = sanitizeTextForSpeech(msg.text);

      if (!cleaned || !/[a-zA-Z0-9]/.test(cleaned)) {
        const emptyWav = encodeWaveformsToPcm16Wav([], SAMPLE_RATE);
        self.postMessage(
          {
            type: "generate-result",
            id: msg.id,
            success: true,
            wavBuffer: emptyWav,
          },
          { transfer: [emptyWav] }
        );
        return;
      }

      let { parts, sampleRate } = await synthesizeSafeText(
        engine,
        cleaned,
        msg.voice
      );

      // Guard against WebGPU driver truncation bugs: if an 8+ word sentence yields
      // impossibly short audio (< 0.11s/word) on WebGPU, fall back cleanly to WASM (q8).
      const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
      const totalSamples = parts.reduce((sum, p) => sum + p.length, 0);
      const durationSec = totalSamples / sampleRate;

      if (
        loadedDevice === "webgpu" &&
        msg.devicePref === "auto" &&
        wordCount >= 8 &&
        durationSec < wordCount * 0.11
      ) {
        console.warn(
          `Kokoro WebGPU produced truncated audio (${durationSec.toFixed(2)}s for ${wordCount} words); switching to WASM (q8).`
        );
        webGpuDegraded = true;
        ttsInstance = null;
        loadedDevice = null;
        engine = await loadKokoroEngine("wasm");
        const retry = await synthesizeSafeText(engine, cleaned, msg.voice);
        parts = retry.parts;
        sampleRate = retry.sampleRate;
      }

      const wavBuffer = encodeWaveformsToPcm16Wav(parts, sampleRate);

      self.postMessage(
        {
          type: "generate-result",
          id: msg.id,
          success: true,
          wavBuffer,
        },
        { transfer: [wavBuffer] }
      );
    } catch (err) {
      self.postMessage({
        type: "generate-result",
        id: msg.id,
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Kokoro synthesis failed for this sentence.",
      });
    }
  }
};

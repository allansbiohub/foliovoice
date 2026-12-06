import type {
  KokoroDevicePreference,
  KokoroStatus,
  KokoroVoiceId,
} from "../types";
import { sanitizeTextForSpeech } from "./textChunker";

interface WorkerStatusMessage {
  type: "status";
  state: "loading" | "ready" | "error";
  progress: number;
  detail: string;
  device: "webgpu" | "wasm" | null;
}

interface WorkerInitResult {
  type: "init-result";
  id: string;
  success: boolean;
  device?: "webgpu" | "wasm" | null;
  error?: string;
}

interface WorkerGenerateResult {
  type: "generate-result";
  id: string;
  success: boolean;
  wavBuffer?: ArrayBuffer;
  error?: string;
}

type WorkerResponse =
  | WorkerStatusMessage
  | WorkerInitResult
  | WorkerGenerateResult;

interface QueuedJob {
  id: string;
  dedupeKey?: string;
  priority: "high" | "low";
  payload:
    | { type: "init"; id: string; devicePref: KokoroDevicePreference }
    | {
        type: "generate-chunk";
        id: string;
        text: string;
        voice: KokoroVoiceId;
        devicePref: KokoroDevicePreference;
      };
  signal?: AbortSignal;
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

let worker: Worker | null = null;
let currentStatus: KokoroStatus = {
  state: "idle",
  progress: 0,
  detail: "",
  device: null,
};
const statusListeners = new Set<(status: KokoroStatus) => void>();

const jobQueue: QueuedJob[] = [];
let activeJob: QueuedJob | null = null;
let jobCounter = 0;

function emitStatus(next: KokoroStatus) {
  currentStatus = next;
  for (const listener of statusListeners) {
    listener(next);
  }
}

function getOrCreateWorker(): Worker {
  if (worker) return worker;

  const instance = new Worker(
    new URL("../workers/kokoroWorker.ts", import.meta.url),
    { type: "module" }
  );

  instance.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const data = event.data;
    if (!data) return;

    if (data.type === "status") {
      emitStatus({
        state: data.state,
        progress: data.progress,
        detail: data.detail,
        device: data.device,
      });
      return;
    }

    if (activeJob && data.id === activeJob.id) {
      const finished = activeJob;
      activeJob = null;

      if (data.type === "init-result") {
        if (data.success) {
          finished.resolve(undefined);
        } else {
          finished.reject(
            new Error(data.error || "Kokoro initialization failed.")
          );
        }
      } else if (data.type === "generate-result") {
        if (data.success && data.wavBuffer) {
          const blob = new Blob([data.wavBuffer], { type: "audio/wav" });
          finished.resolve(blob);
        } else {
          finished.reject(
            new Error(data.error || "Kokoro speech generation failed.")
          );
        }
      }

      pumpQueue();
    }
  };

  instance.onerror = (err) => {
    const message =
      err?.message || "Kokoro background worker encountered an error.";
    emitStatus({
      state: "error",
      progress: 0,
      detail: message,
      device: null,
    });
    if (activeJob) {
      const failed = activeJob;
      activeJob = null;
      failed.reject(new Error(message));
    }
    pumpQueue();
  };

  worker = instance;
  return instance;
}

function insertJobByPriority(job: QueuedJob) {
  if (job.priority === "high") {
    const firstLowIdx = jobQueue.findIndex((j) => j.priority === "low");
    if (firstLowIdx === -1) {
      jobQueue.push(job);
    } else {
      jobQueue.splice(firstLowIdx, 0, job);
    }
  } else {
    jobQueue.push(job);
  }
}

function pumpQueue() {
  if (activeJob) return;

  while (jobQueue.length > 0) {
    const next = jobQueue.shift()!;
    if (next.signal?.aborted) {
      next.reject(new DOMException("Speech synthesis cancelled", "AbortError"));
      continue;
    }
    activeJob = next;
    try {
      const w = getOrCreateWorker();
      w.postMessage(next.payload);
    } catch (err) {
      activeJob = null;
      next.reject(err);
      continue;
    }
    return;
  }
}

function enqueueJob<T>(
  job: Omit<QueuedJob, "id" | "promise" | "resolve" | "reject">
): Promise<T> {
  if (job.signal?.aborted) {
    return Promise.reject(
      new DOMException("Speech synthesis cancelled", "AbortError")
    );
  }

  // Deduplicate & promote priority when a high-priority request targets an already-queued prefetch
  if (job.dedupeKey && !job.signal) {
    if (activeJob && activeJob.dedupeKey === job.dedupeKey) {
      if (job.priority === "high") {
        activeJob.priority = "high";
      }
      return activeJob.promise as Promise<T>;
    }
    const existingIdx = jobQueue.findIndex((j) => j.dedupeKey === job.dedupeKey);
    if (existingIdx !== -1) {
      const existing = jobQueue[existingIdx];
      if (job.priority === "high" && existing.priority === "low") {
        existing.priority = "high";
        jobQueue.splice(existingIdx, 1);
        insertJobByPriority(existing);
      }
      return existing.promise as Promise<T>;
    }
  }

  let resolveFn!: (value: unknown) => void;
  let rejectFn!: (reason: unknown) => void;

  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve as (value: unknown) => void;
    rejectFn = reject;
  });

  const id = `kokoro-${++jobCounter}-${Date.now()}`;
  const fullJob: QueuedJob = {
    id,
    dedupeKey: job.dedupeKey,
    priority: job.priority,
    payload: { ...job.payload, id } as QueuedJob["payload"],
    signal: job.signal,
    promise,
    resolve: resolveFn,
    reject: rejectFn,
  };

  insertJobByPriority(fullJob);

  if (job.signal) {
    job.signal.addEventListener(
      "abort",
      () => {
        const idx = jobQueue.indexOf(fullJob);
        if (idx !== -1) {
          jobQueue.splice(idx, 1);
          rejectFn(new DOMException("Speech synthesis cancelled", "AbortError"));
        }
      },
      { once: true }
    );
  }

  pumpQueue();
  return promise;
}

/**
 * Immediately clears all queued background prefetch jobs so user skips,
 * chapter jumps, or voice changes synthesize without waiting behind stale work.
 */
export function cancelLowPriorityKokoroJobs(): void {
  for (let i = jobQueue.length - 1; i >= 0; i--) {
    const item = jobQueue[i];
    if (item.priority === "low" && item.payload.type === "generate-chunk") {
      jobQueue.splice(i, 1);
      item.reject(new DOMException("Prefetch superseded", "AbortError"));
    }
  }
}

export function getKokoroStatus(): KokoroStatus {
  return currentStatus;
}

export function subscribeKokoroStatus(
  listener: (status: KokoroStatus) => void
): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export function warmupKokoro(
  devicePref: KokoroDevicePreference = "auto"
): Promise<void> {
  return enqueueJob<void>({
    priority: "low",
    payload: {
      type: "init",
      id: "",
      devicePref,
    },
  });
}

/**
 * Synthesizes a single short sentence chunk via Kokoro-82M.
 * When dedupeKey is provided, high-priority playback automatically promotes
 * an already-queued background prefetch job instead of duplicating or aborting it.
 */
export function synthesizeKokoroChunk(
  chunkText: string,
  voice: KokoroVoiceId,
  options?: {
    devicePref?: KokoroDevicePreference;
    priority?: "high" | "low";
    signal?: AbortSignal;
    dedupeKey?: string;
  }
): Promise<Blob> {
  return enqueueJob<Blob>({
    priority: options?.priority ?? "high",
    signal: options?.signal,
    dedupeKey: options?.dedupeKey,
    payload: {
      type: "generate-chunk",
      id: "",
      text: chunkText,
      voice,
      devicePref: options?.devicePref ?? "auto",
    },
  });
}

/**
 * Synthesizes complete text (e.g., voice preview or full block) into a single WAV Blob.
 * The worker safely sub-splits long text and concatenates all waveforms so nothing is ever truncated.
 */
export async function synthesizeWithKokoro(
  text: string,
  voice: KokoroVoiceId,
  options?: {
    devicePref?: KokoroDevicePreference;
    priority?: "high" | "low";
    signal?: AbortSignal;
  }
): Promise<Blob> {
  const cleaned = sanitizeTextForSpeech(text);
  return synthesizeKokoroChunk(cleaned, voice, options);
}

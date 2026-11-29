import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const MAX_TTS_CHARS = 2600;
const MAX_CACHE_ENTRIES = 60;
const MIN_REQUEST_GAP_MS = 1200;

// In-memory LRU cache of synthesized WAV buffers to avoid redundant API calls
const wavLruCache = new Map<string, Buffer>();

function getCachedWav(key: string): Buffer | undefined {
  const hit = wavLruCache.get(key);
  if (!hit) return undefined;
  wavLruCache.delete(key);
  wavLruCache.set(key, hit);
  return hit;
}

function setCachedWav(key: string, buffer: Buffer): void {
  if (wavLruCache.has(key)) {
    wavLruCache.delete(key);
  }
  wavLruCache.set(key, buffer);
  if (wavLruCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = wavLruCache.keys().next().value;
    if (oldestKey !== undefined) {
      wavLruCache.delete(oldestKey);
    }
  }
}

// Serialized upstream request queue to prevent burst RPM 429 spikes
let ttsQueueTail: Promise<void> = Promise.resolve();
let lastUpstreamCallAt = 0;

function enqueueUpstream<T>(task: () => Promise<T>): Promise<T> {
  const run = ttsQueueTail.then(async () => {
    const elapsed = Date.now() - lastUpstreamCallAt;
    if (lastUpstreamCallAt > 0 && elapsed < MIN_REQUEST_GAP_MS) {
      await new Promise((r) => setTimeout(r, MIN_REQUEST_GAP_MS - elapsed));
    }
    try {
      return await task();
    } finally {
      lastUpstreamCallAt = Date.now();
    }
  });
  ttsQueueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function generateSpeechWithRetry(
  text: string,
  voiceName: string,
  style: string,
  maxRetries = 2
): Promise<Buffer> {
  const cacheKey = `${voiceName}::${style}::${text}`;
  const cached = getCachedWav(cacheKey);
  if (cached) {
    return cached;
  }

  return enqueueUpstream(async () => {
    // Re-check cache in case an identical request just finished ahead in the queue
    const cachedAfterWait = getCachedWav(cacheKey);
    if (cachedAfterWait) {
      return cachedAfterWait;
    }

    const ai = getGenAIClient();
    let lastError: unknown;
    const retryDelaysMs = [2500, 6000];

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const part: { text: string; speechMetadata?: { style: string } } = {
          text,
        };
        if (style.trim()) {
          part.speechMetadata = { style: style.trim() };
        }

        const response = await ai.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [part],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const base64Audio =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

        if (!base64Audio) {
          throw new Error("No audio data returned from speech model.");
        }

        const wavBuffer = Buffer.from(base64Audio, "base64");
        setCachedWav(cacheKey, wavBuffer);
        return wavBuffer;
      } catch (err: unknown) {
        lastError = err;
        const status =
          typeof err === "object" && err !== null && "status" in err
            ? Number((err as { status?: number }).status)
            : 0;
        const msg = err instanceof Error ? err.message : "";
        const isDailyQuota =
          msg.includes("GenerateRequestsPerDay") ||
          msg.includes("per day limit") ||
          msg.includes("FreeTier");
        const isRateLimit =
          status === 429 ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("429");
        // Never waste retries on daily quota exhaustion; only retry transient RPM / 5xx spikes
        const isRetryable =
          (!isDailyQuota && isRateLimit) ||
          status === 500 ||
          status === 503 ||
          status === 0;

        if (!isRetryable || attempt === maxRetries) {
          break;
        }
        const delay = retryDelaysMs[attempt] ?? 5000;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    throw lastError;
  });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      ttsModel: "gemini-3.8-flash-lite-tts",
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post("/api/tts", async (req, res) => {
    try {
      const rawText = typeof req.body?.text === "string" ? req.body.text : "";
      const cleanedText = rawText.replace(/\s+/g, " ").trim();

      if (!cleanedText) {
        res
          .status(400)
          .json({ error: "Text content is required for speech synthesis." });
        return;
      }

      if (cleanedText.length > MAX_TTS_CHARS) {
        res.status(400).json({
          error: `Text segment exceeds maximum length of ${MAX_TTS_CHARS} characters.`,
        });
        return;
      }

      const requestedVoice =
        typeof req.body?.voice === "string" && ALLOWED_VOICES.has(req.body.voice)
          ? req.body.voice
          : "Kore";

      const rawStyle = typeof req.body?.style === "string" ? req.body.style : "";
      const safeStyle = rawStyle.slice(0, 160);

      const wavBuffer = await generateSpeechWithRetry(
        cleanedText,
        requestedVoice,
        safeStyle
      );

      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wavBuffer.length));
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.status(200).send(wavBuffer);
    } catch (err: unknown) {
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: number }).status)
          : 500;
      const message =
        err instanceof Error ? err.message : "Failed to synthesize speech audio.";
      const isDailyQuota =
        message.includes("GenerateRequestsPerDay") ||
        message.includes("per day limit") ||
        message.includes("FreeTier");
      const isRateLimit =
        status === 429 ||
        message.includes("RESOURCE_EXHAUSTED") ||
        message.includes("429");

      if (isDailyQuota) {
        console.warn("[/api/tts] Free-tier daily TTS quota exhausted (10/day).");
      } else if (isRateLimit) {
        console.warn("[/api/tts] Transient TTS rate limit (429).");
      } else {
        console.error("[/api/tts] Error:", message);
      }

      let userMessage = message;
      let httpStatus = status >= 400 && status < 600 ? status : 500;

      if (status === 401 || status === 403 || message.includes("API_KEY")) {
        userMessage =
          "Speech synthesis API key is missing or invalid. Check Settings > Secrets, or switch to Device Offline Voice.";
      } else if (isDailyQuota) {
        httpStatus = 429;
        userMessage =
          "Studio Natural Voice reached the free-tier daily quota (10 requests/day). Select a billing-enabled API key in Settings > Secrets for higher quota, or continue listening with Device Offline Voice.";
      } else if (isRateLimit) {
        httpStatus = 429;
        userMessage =
          "Speech synthesis rate limit reached. Wait a moment and retry, use a billing-enabled API key in Settings > Secrets, or switch to Device Offline Voice.";
      }

      res.status(httpStatus).json({
        error: userMessage,
        rateLimited: isRateLimit,
        quotaExhausted: isDailyQuota,
      });
    }
  });

  const distPath = path.resolve(__dirname, "dist");
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FolioVoice server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

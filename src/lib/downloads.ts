import { synthesizeKokoroChunk } from "./kokoroClient";
import { getCachedAudioBlob, getPdfBinary, putCachedAudioBlob } from "./storage";
import { splitTextIntoSpeechChunks } from "./textChunker";
import { getKokoroVoiceProfile, getNarrationStylePrompt } from "./voices";
import {
  AudioEngine,
  KokoroDevicePreference,
  KokoroVoiceId,
  NarrationStyleId,
  PdfDocumentRecord,
  VoiceId,
} from "../types";

export function sanitizeFileName(name: string): string {
  return (
    name
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9\s-_]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .toLowerCase()
      .slice(0, 72) || "document"
  );
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// --- Minimal Standards-Compliant PDF 1.4 Generator (for built-in starter volumes) ---

function escapePdfText(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += " " + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildSamplePdfBlob(doc: PdfDocumentRecord): Blob {
  const pageNumbers = doc.pages.length > 0
    ? doc.pages.map((p) => p.pageNumber)
    : [1];

  const pageStreams: string[] = [];

  for (const pageNum of pageNumbers) {
    const segs = doc.segments.filter((s) => s.pageNumber === pageNum);
    const ops: string[] = [];

    // Header
    ops.push("BT");
    ops.push("/F1 9 Tf");
    ops.push("64 748 Td");
    ops.push(`(${escapePdfText(doc.title)}  -  ${escapePdfText(doc.author)}) Tj`);
    ops.push("ET");

    let y = 716;

    if (pageNum === 1) {
      ops.push("BT");
      ops.push("/F2 20 Tf");
      ops.push(`64 ${y} Td`);
      ops.push(`(${escapePdfText(doc.title)}) Tj`);
      ops.push("ET");
      y -= 24;

      ops.push("BT");
      ops.push("/F1 11 Tf");
      ops.push(`64 ${y} Td`);
      ops.push(`(${escapePdfText(doc.author)}) Tj`);
      ops.push("ET");
      y -= 32;
    }

    for (const seg of segs) {
      if (y < 76) break;
      if (seg.isHeading) {
        y -= 8;
        const lines = wrapTextLines(seg.text, 62);
        for (const line of lines) {
          if (y < 76) break;
          ops.push("BT");
          ops.push("/F2 13 Tf");
          ops.push(`64 ${y} Td`);
          ops.push(`(${escapePdfText(line)}) Tj`);
          ops.push("ET");
          y -= 19;
        }
        y -= 4;
      } else {
        const lines = wrapTextLines(seg.text, 78);
        for (const line of lines) {
          if (y < 76) break;
          ops.push("BT");
          ops.push("/F1 11 Tf");
          ops.push(`64 ${y} Td`);
          ops.push(`(${escapePdfText(line)}) Tj`);
          ops.push("ET");
          y -= 16;
        }
        y -= 10;
      }
    }

    // Footer page number
    ops.push("BT");
    ops.push("/F1 9 Tf");
    ops.push("296 42 Td");
    ops.push(`(${pageNum}) Tj`);
    ops.push("ET");

    pageStreams.push(ops.join("\n"));
  }

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica Regular, 4: Helvetica Bold
  // Then for each page i: (5 + i*2) = Page, (6 + i*2) = Content Stream
  const objects: string[] = [];
  const pageObjIds = pageStreams.map((_, i) => 5 + i * 2);

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj`
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>\nendobj"
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>\nendobj"
  );

  pageStreams.forEach((stream, i) => {
    const pageId = 5 + i * 2;
    const contentId = 6 + i * 2;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`
    );
  });

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteOffset = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    byteOffset += bytes.length;
  };

  pushStr("%PDF-1.4\n");

  for (const obj of objects) {
    offsets.push(byteOffset);
    pushStr(obj + "\n");
  }

  const xrefOffset = byteOffset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

export async function downloadDocumentPdfFile(doc: PdfDocumentRecord): Promise<void> {
  const filename = doc.fileName.toLowerCase().endsWith(".pdf")
    ? doc.fileName
    : `${sanitizeFileName(doc.title)}.pdf`;

  if (doc.hasRawPdf) {
    const buffer = await getPdfBinary(doc.id);
    if (buffer) {
      const blob = new Blob([buffer], { type: "application/pdf" });
      triggerBlobDownload(blob, filename);
      return;
    }
  }

  const generatedBlob = buildSamplePdfBlob(doc);
  triggerBlobDownload(generatedBlob, filename);
}

export function downloadDocumentTranscriptFile(doc: PdfDocumentRecord): void {
  const lines: string[] = [
    doc.title,
    `Author: ${doc.author}`,
    `Pages: ${doc.pageCount}`,
    "",
  ];

  const toc = doc.bookmarks.filter((b) => b.source !== "user");
  if (toc.length > 0) {
    lines.push("Contents:");
    for (const bm of toc) {
      const indent = "  ".repeat(bm.level);
      lines.push(`${indent}- ${bm.title} (p. ${bm.pageNumber})`);
    }
    lines.push("", "----------------------------------------", "");
  }

  let lastPage = 0;
  for (const seg of doc.segments) {
    if (seg.pageNumber !== lastPage) {
      if (lastPage !== 0) lines.push("");
      lines.push(`[Page ${seg.pageNumber}]`);
      lines.push("");
      lastPage = seg.pageNumber;
    }
    lines.push(seg.text);
    lines.push("");
  }

  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  triggerBlobDownload(blob, `${sanitizeFileName(doc.title)}-transcript.txt`);
}

// --- Seamless WAV Concatenation (strips RIFF headers from each clip and writes 1 clean WAV) ---

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Uint8Array;
}

function parseWavBuffer(buffer: ArrayBuffer): ParsedWav {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Default Gemini 3.8 TTS format (24kHz, mono, 16-bit)
  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataLength = Math.max(0, buffer.byteLength - 44);

  if (
    buffer.byteLength >= 44 &&
    view.getUint32(0, false) === 0x52494646 && // "RIFF"
    view.getUint32(8, false) === 0x57415645 // "WAVE"
  ) {
    let offset = 12;
    while (offset + 8 <= buffer.byteLength) {
      const chunkId = view.getUint32(offset, false);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 0x666d7420 && offset + 24 <= buffer.byteLength) {
        // "fmt "
        numChannels = view.getUint16(offset + 10, true);
        sampleRate = view.getUint32(offset + 12, true);
        bitsPerSample = view.getUint16(offset + 22, true);
      } else if (chunkId === 0x64617461) {
        // "data"
        dataOffset = offset + 8;
        dataLength = Math.min(chunkSize, buffer.byteLength - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData: bytes.subarray(dataOffset, dataOffset + dataLength),
  };
}

export async function mergeWavBlobs(blobs: Blob[]): Promise<Blob> {
  if (blobs.length === 0) {
    throw new Error("No audio clips available to merge.");
  }
  if (blobs.length === 1) {
    return blobs[0];
  }

  const parsedClips: ParsedWav[] = [];
  for (const blob of blobs) {
    const ab = await blob.arrayBuffer();
    parsedClips.push(parseWavBuffer(ab));
  }

  const { sampleRate, numChannels, bitsPerSample } = parsedClips[0];
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  // Add a subtle 220ms natural pause between paragraphs (zeros in 16-bit PCM)
  const silenceBytesCount =
    Math.floor(sampleRate * 0.22) * numChannels * (bitsPerSample / 8);
  const silenceGap = new Uint8Array(silenceBytesCount);

  let totalPcmBytes = 0;
  for (let i = 0; i < parsedClips.length; i++) {
    totalPcmBytes += parsedClips[i].pcmData.byteLength;
    if (i < parsedClips.length - 1) {
      totalPcmBytes += silenceGap.byteLength;
    }
  }

  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, totalPcmBytes, true);

  const parts: BlobPart[] = [header];
  for (let i = 0; i < parsedClips.length; i++) {
    parts.push(parsedClips[i].pcmData as unknown as BlobPart);
    if (i < parsedClips.length - 1) {
      parts.push(silenceGap as unknown as BlobPart);
    }
  }

  return new Blob(parts, { type: "audio/wav" });
}

export async function synthesizeAndDownloadAudioWav(params: {
  doc: PdfDocumentRecord;
  startSegment: number;
  endSegment: number;
  engine: AudioEngine;
  voice: VoiceId;
  kokoroVoice: KokoroVoiceId;
  kokoroDevice: KokoroDevicePreference;
  style: NarrationStyleId;
  labelSuffix?: string;
  signal: AbortSignal;
  onProgress: (completed: number, total: number) => void;
}): Promise<void> {
  const {
    doc,
    startSegment,
    endSegment,
    engine,
    voice,
    kokoroVoice,
    kokoroDevice,
    style,
    labelSuffix,
    signal,
    onProgress,
  } = params;

  const start = Math.max(0, startSegment);
  const end = Math.min(doc.segments.length - 1, endSegment);
  const total = Math.max(1, end - start + 1);
  const useKokoro = engine !== "neural";
  const stylePrompt = getNarrationStylePrompt(style);

  const clips: Blob[] = [];
  onProgress(0, total);

  for (let idx = start; idx <= end; idx++) {
    if (signal.aborted) {
      throw new DOMException("Audio export cancelled", "AbortError");
    }

    const seg = doc.segments[idx];

    if (useKokoro) {
      const sentenceChunks = splitTextIntoSpeechChunks(seg.text);
      const effectiveChunks =
        sentenceChunks.length > 0 ? sentenceChunks : [seg.text];

      for (let cIdx = 0; cIdx < effectiveChunks.length; cIdx++) {
        if (signal.aborted) {
          throw new DOMException("Audio export cancelled", "AbortError");
        }
        const chunkCacheKey = `kokoro-v2::${doc.id}::${idx}::${cIdx}::${kokoroVoice}`;
        let chunkBlob = await getCachedAudioBlob(chunkCacheKey);
        if (!chunkBlob) {
          chunkBlob = await synthesizeKokoroChunk(
            effectiveChunks[cIdx],
            kokoroVoice,
            {
              devicePref: kokoroDevice,
              priority: "high",
              signal,
            }
          );
          await putCachedAudioBlob(chunkCacheKey, chunkBlob);
        }
        clips.push(chunkBlob);
      }
    } else {
      const cacheKey = `${doc.id}::${idx}::${voice}::${style}`;
      let blob = await getCachedAudioBlob(cacheKey);

      if (!blob) {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: seg.text,
            voice,
            style: stylePrompt,
          }),
          signal,
        });

        if (!res.ok) {
          let errMsg = `Speech synthesis failed (${res.status}).`;
          try {
            const data = (await res.json()) as { error?: string };
            if (data.error) errMsg = data.error;
          } catch {
            // ignore
          }
          throw new Error(errMsg);
        }

        blob = await res.blob();
        await putCachedAudioBlob(cacheKey, blob);
      }

      clips.push(blob);
    }

    onProgress(idx - start + 1, total);
  }

  if (signal.aborted) {
    throw new DOMException("Audio export cancelled", "AbortError");
  }

  const mergedWav = await mergeWavBlobs(clips);
  const suffix = labelSuffix ? `-${sanitizeFileName(labelSuffix)}` : "";
  const voiceTag = useKokoro
    ? sanitizeFileName(getKokoroVoiceProfile(kokoroVoice).name)
    : voice.toLowerCase();
  const filename = `${sanitizeFileName(doc.title)}${suffix}-${voiceTag}.wav`;
  triggerBlobDownload(mergedWav, filename);
}

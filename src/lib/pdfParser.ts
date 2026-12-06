import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { BookmarkItem, DocumentPage, PdfDocumentRecord, SpeechSegment } from "../types";
import { sanitizeTextForSpeech } from "./textChunker";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RawLine {
  text: string;
  y: number;
  x: number;
  fontSize: number;
}

interface ExtractedPageInfo {
  pageNumber: number;
  lines: RawLine[];
  paragraphs: Array<{ text: string; isHeading: boolean; fontSize: number }>;
}

function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitParagraphIntoSegments(text: string, maxChars = 1200): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences = cleaned.match(/[^.!?]+(?:[.!?]+["”')]*|$)/g) ?? [cleaned];
  const chunks: string[] = [];
  let current = "";

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if (!current) {
      if (sentence.length > maxChars * 1.4) {
        // Hard split very long run-on sentence on commas/spaces
        const words = sentence.split(" ");
        let part = "";
        for (const w of words) {
          if ((part + " " + w).trim().length > maxChars) {
            if (part) chunks.push(part.trim());
            part = w;
          } else {
            part = (part + " " + w).trim();
          }
        }
        current = part;
      } else {
        current = sentence;
      }
    } else if ((current + " " + sentence).length <= maxChars) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function findBestSegmentOnPage(
  segments: SpeechSegment[],
  pageNumber: number,
  bookmarkTitle: string
): number {
  const pageSegments = segments.filter((s) => s.pageNumber === pageNumber);
  if (pageSegments.length === 0) {
    const nearest = segments.find((s) => s.pageNumber >= pageNumber);
    return nearest ? nearest.index : 0;
  }

  const normTitle = normalizeTitle(bookmarkTitle);
  if (normTitle.length >= 3) {
    const titleWords = normTitle.split(" ").filter((w) => w.length > 2);
    let bestSeg = pageSegments[0];
    let bestScore = 0;

    for (const seg of pageSegments) {
      const normSeg = normalizeTitle(seg.text);
      if (normSeg === normTitle) return seg.index;
      if (normSeg.includes(normTitle)) return seg.index;

      let score = 0;
      for (const w of titleWords) {
        if (normSeg.includes(w)) score += 1;
      }
      if (seg.isHeading) score += 0.5;
      if (score > bestScore && score >= Math.max(1, titleWords.length * 0.5)) {
        bestScore = score;
        bestSeg = seg;
      }
    }
    return bestSeg.index;
  }

  return pageSegments[0].index;
}

async function resolveDestinationPage(
  pdf: pdfjsLib.PDFDocumentProxy,
  dest: unknown
): Promise<number | null> {
  try {
    let resolved = dest;
    if (typeof dest === "string") {
      resolved = await pdf.getDestination(dest);
    }
    if (Array.isArray(resolved) && resolved.length > 0) {
      const ref = resolved[0];
      if (typeof ref === "number") {
        return ref + 1;
      }
      if (ref && typeof ref === "object") {
        const idx = await pdf.getPageIndex(ref);
        return idx + 1;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function extractOutlineBookmarks(
  pdf: pdfjsLib.PDFDocumentProxy,
  segments: SpeechSegment[],
  docId: string
): Promise<BookmarkItem[]> {
  const outline = await pdf.getOutline();
  if (!outline || outline.length === 0) return [];

  const results: BookmarkItem[] = [];
  const now = Date.now();
  let counter = 0;

  async function walk(items: Array<{ title: string; dest?: unknown; items?: unknown[] }>, level: number) {
    for (const item of items) {
      const title = (item.title || "").replace(/\s+/g, " ").trim();
      if (title) {
        const pageNum = (await resolveDestinationPage(pdf, item.dest)) ?? 1;
        const clampedPage = Math.max(1, Math.min(pdf.numPages, pageNum));
        const segmentIndex = findBestSegmentOnPage(segments, clampedPage, title);
        results.push({
          id: `${docId}-outline-${counter++}`,
          title,
          pageNumber: clampedPage,
          segmentIndex,
          level: Math.min(level, 3),
          source: "pdf-outline",
          createdAt: now,
        });
      }
      if (Array.isArray(item.items) && item.items.length > 0) {
        await walk(
          item.items as Array<{ title: string; dest?: unknown; items?: unknown[] }>,
          level + 1
        );
      }
    }
  }

  await walk(
    outline as Array<{ title: string; dest?: unknown; items?: unknown[] }>,
    0
  );
  return results;
}

function extractPrintedTocBookmarks(
  extractedPages: ExtractedPageInfo[],
  segments: SpeechSegment[],
  docId: string,
  totalPages: number
): BookmarkItem[] {
  const scanLimit = Math.min(12, extractedPages.length);
  const tocEntries: Array<{ title: string; printedPage: number; level: number; tocPage: number }> = [];

  let inTocRegion = false;
  let tocEndPage = 0;

  for (let i = 0; i < scanLimit; i++) {
    const page = extractedPages[i];
    const pageJoined = page.lines.map((l) => l.text).join("\n");
    const hasTocHeader = /\b(table of contents|contents)\b/i.test(pageJoined);

    if (hasTocHeader) {
      inTocRegion = true;
      tocEndPage = page.pageNumber + 2;
    }

    if (!inTocRegion && i > 4) continue;
    if (inTocRegion && page.pageNumber > tocEndPage) break;

    let pageMatches = 0;
    for (const line of page.lines) {
      const text = line.text.trim();
      if (text.length < 4 || text.length > 140) continue;
      if (/^(table of contents|contents|page)$/i.test(text)) continue;

      // Match patterns like "Chapter 1: Intro ....... 12" or "1.2 Methods   14"
      const match = text.match(/^(.+?)\s*(?:\.{2,}|\s{2,}|\s+)\s*(\d{1,4})$/);
      if (match) {
        const rawTitle = match[1].replace(/\.+$/, "").trim();
        const printedPage = parseInt(match[2], 10);
        if (
          rawTitle.length >= 3 &&
          !/^\d+$/.test(rawTitle) &&
          printedPage >= 1 &&
          printedPage <= totalPages + 25
        ) {
          const isSubSection = /^\d+\.\d+/.test(rawTitle) || line.x > 95;
          tocEntries.push({
            title: rawTitle,
            printedPage,
            level: isSubSection ? 1 : 0,
            tocPage: page.pageNumber,
          });
          pageMatches++;
        }
      }
    }

    if (pageMatches >= 2) {
      inTocRegion = true;
      tocEndPage = Math.max(tocEndPage, page.pageNumber + 1);
    }
  }

  if (tocEntries.length < 2) return [];

  // Estimate offset between printed page numbers and actual PDF page index
  let pageOffset = 0;
  for (const entry of tocEntries.slice(0, 5)) {
    const normEntry = normalizeTitle(entry.title);
    if (normEntry.length < 4) continue;
    const matchedSeg = segments.find(
      (s) =>
        s.pageNumber > entry.tocPage &&
        normalizeTitle(s.text).includes(normEntry)
    );
    if (matchedSeg) {
      pageOffset = matchedSeg.pageNumber - entry.printedPage;
      break;
    }
  }

  const now = Date.now();
  const seen = new Set<string>();
  const bookmarks: BookmarkItem[] = [];

  for (let i = 0; i < tocEntries.length; i++) {
    const entry = tocEntries[i];
    const targetPage = Math.max(
      1,
      Math.min(totalPages, entry.printedPage + pageOffset)
    );
    const dedupKey = `${normalizeTitle(entry.title)}-${targetPage}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    bookmarks.push({
      id: `${docId}-toc-${i}`,
      title: entry.title,
      pageNumber: targetPage,
      segmentIndex: findBestSegmentOnPage(segments, targetPage, entry.title),
      level: entry.level,
      source: "toc-page",
      createdAt: now,
    });
  }

  return bookmarks;
}

function extractHeadingBookmarks(
  segments: SpeechSegment[],
  docId: string
): BookmarkItem[] {
  const now = Date.now();
  const headings = segments.filter(
    (s) =>
      s.isHeading &&
      s.text.length >= 4 &&
      s.text.length <= 100 &&
      !/^\d+$/.test(s.text.trim())
  );

  const bookmarks: BookmarkItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < headings.length && bookmarks.length < 40; i++) {
    const h = headings[i];
    const key = normalizeTitle(h.text);
    if (seen.has(key)) continue;
    seen.add(key);

    bookmarks.push({
      id: `${docId}-hdg-${i}`,
      title: h.text,
      pageNumber: h.pageNumber,
      segmentIndex: h.index,
      level: h.headingLevel ?? 0,
      source: "heading",
      createdAt: now,
    });
  }

  return bookmarks;
}

async function renderCoverThumbnail(pdf: pdfjsLib.PDFDocumentProxy): Promise<string> {
  try {
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const targetWidth = 360;
    const scale = Math.min(2, targetWidth / viewport.width);
    const scaledViewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(scaledViewport.width);
    canvas.height = Math.floor(scaledViewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport: scaledViewport,
      canvas,
    }).promise;

    return canvas.toDataURL("image/jpeg", 0.84);
  } catch {
    return "";
  }
}

export interface ParsePdfProgress {
  phase: "loading" | "extracting" | "bookmarks" | "thumbnail";
  currentPage: number;
  totalPages: number;
}

export async function parseUploadedPdf(
  file: File,
  onProgress?: (p: ParsePdfProgress) => void
): Promise<{ record: PdfDocumentRecord; buffer: ArrayBuffer }> {
  onProgress?.({ phase: "loading", currentPage: 0, totalPages: 1 });

  const buffer = await file.arrayBuffer();
  // Clone buffer so pdfjs transferring/detaching the worker copy never mutates our stored copy
  const workerCopy = buffer.slice(0);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(workerCopy) });
  const pdf = await loadingTask.promise;

  const metadata = await pdf.getMetadata().catch(() => null);
  const info = (metadata?.info ?? {}) as Record<string, unknown>;
  const rawTitle =
    typeof info.Title === "string" && info.Title.trim().length > 1
      ? info.Title.trim()
      : file.name.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();
  const rawAuthor =
    typeof info.Author === "string" && info.Author.trim().length > 1
      ? info.Author.trim()
      : "Uploaded PDF";

  const extractedPages: ExtractedPageInfo[] = [];
  const allFontSizes: number[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    onProgress?.({
      phase: "extracting",
      currentPage: pageNum,
      totalPages: pdf.numPages,
    });

    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    interface RawSpan {
      str: string;
      x: number;
      y: number;
      fontSize: number;
    }

    const spans: RawSpan[] = [];
    for (const item of textContent.items) {
      if (!("str" in item)) continue;
      const str = item.str;
      if (!str || !str.trim()) continue;
      const transform = item.transform;
      const fontSize = Math.max(6, Math.hypot(transform[0], transform[1]) || item.height || 11);
      spans.push({
        str,
        x: transform[4],
        y: transform[5],
        fontSize,
      });
      allFontSizes.push(Math.round(fontSize * 2) / 2);
    }

    // Group spans into visual lines (descending Y in PDF coords)
    spans.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: RawLine[] = [];

    for (const span of spans) {
      const lastLine = lines[lines.length - 1];
      const yTolerance = Math.max(3, span.fontSize * 0.45);

      if (lastLine && Math.abs(lastLine.y - span.y) <= yTolerance) {
        const needsSpace =
          !lastLine.text.endsWith(" ") &&
          !lastLine.text.endsWith("-") &&
          !span.str.startsWith(" ");
        lastLine.text += (needsSpace ? " " : "") + span.str;
        lastLine.fontSize = Math.max(lastLine.fontSize, span.fontSize);
      } else {
        lines.push({
          text: span.str,
          y: span.y,
          x: span.x,
          fontSize: span.fontSize,
        });
      }
    }

    extractedPages.push({
      pageNumber: pageNum,
      lines: lines.map((l) => ({ ...l, text: sanitizeTextForSpeech(l.text) })),
      paragraphs: [],
    });
  }

  // Compute median body font size across document to spot headings reliably
  allFontSizes.sort((a, b) => a - b);
  const medianFontSize =
    allFontSizes.length > 0 ? allFontSizes[Math.floor(allFontSizes.length * 0.5)] : 11;

  const segments: SpeechSegment[] = [];
  const pages: DocumentPage[] = [];
  let paragraphCounter = 0;

  for (const page of extractedPages) {
    const paragraphs: Array<{ text: string; isHeading: boolean; fontSize: number }> = [];
    let currentText = "";
    let currentIsHeading = false;
    let currentFontSize = medianFontSize;
    let prevY: number | null = null;

    const flush = () => {
      const cleaned = sanitizeTextForSpeech(currentText);
      if (cleaned) {
        paragraphs.push({
          text: cleaned,
          isHeading: currentIsHeading,
          fontSize: currentFontSize,
        });
      }
      currentText = "";
    };

    for (const line of page.lines) {
      if (!line.text) continue;

      // Skip isolated lone page numbers at extreme top/bottom
      if (/^\d{1,4}$/.test(line.text) && (line === page.lines[0] || line === page.lines[page.lines.length - 1])) {
        continue;
      }

      const lineIsHeading =
        (line.fontSize >= medianFontSize * 1.22 && line.text.length <= 115) ||
        (/^(chapter|part|section)\s+[0-9ivx]+/i.test(line.text) && line.text.length <= 90);

      const yGap = prevY !== null ? prevY - line.y : 0;
      const isParagraphBreak =
        prevY !== null &&
        (yGap > Math.max(line.fontSize * 1.55, medianFontSize * 1.65) ||
          lineIsHeading !== currentIsHeading);

      if (isParagraphBreak) {
        flush();
      }

      if (!currentText) {
        currentText = line.text;
        currentIsHeading = lineIsHeading;
        currentFontSize = line.fontSize;
      } else if (currentText.endsWith("-") && !currentText.endsWith(" -")) {
        currentText = currentText.slice(0, -1) + line.text;
      } else {
        currentText += " " + line.text;
      }

      prevY = line.y;
    }
    flush();

    // Coalesce consecutive short non-heading paragraphs on the same page to minimize TTS RPM usage
    const coalesced: Array<{ text: string; isHeading: boolean; fontSize: number }> = [];
    for (const para of paragraphs) {
      const prev = coalesced[coalesced.length - 1];
      if (
        prev &&
        !prev.isHeading &&
        !para.isHeading &&
        prev.text.length + 1 + para.text.length <= 950
      ) {
        prev.text = `${prev.text} ${para.text}`;
      } else {
        coalesced.push({ ...para });
      }
    }

    page.paragraphs = coalesced;

    const firstSegmentIndex = segments.length;
    let pageWords = 0;

    for (const para of coalesced) {
      const pIdx = paragraphCounter++;
      const chunks = para.isHeading
        ? [para.text]
        : splitParagraphIntoSegments(para.text, 1200);

      for (const chunk of chunks) {
        const wc = chunk.split(/\s+/).filter(Boolean).length;
        pageWords += wc;
        segments.push({
          index: segments.length,
          pageNumber: page.pageNumber,
          paragraphIndex: pIdx,
          text: chunk,
          wordCount: wc,
          isHeading: para.isHeading,
          headingLevel: para.isHeading
            ? para.fontSize >= medianFontSize * 1.45
              ? 0
              : 1
            : undefined,
        });
      }
    }

    const lastSegmentIndex = Math.max(firstSegmentIndex, segments.length - 1);
    pages.push({
      pageNumber: page.pageNumber,
      wordCount: pageWords,
      firstSegmentIndex,
      lastSegmentIndex,
    });
  }

  if (segments.length === 0) {
    segments.push({
      index: 0,
      pageNumber: 1,
      paragraphIndex: 0,
      text: "This PDF appears to contain scanned images without embedded selectable text. Upload a text-based PDF to listen to its contents.",
      wordCount: 20,
    });
  }

  const docId = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  onProgress?.({ phase: "bookmarks", currentPage: pdf.numPages, totalPages: pdf.numPages });

  let bookmarks = await extractOutlineBookmarks(pdf, segments, docId);
  let tocSource: PdfDocumentRecord["tocSource"] = "pdf-outline";

  if (bookmarks.length === 0) {
    bookmarks = extractPrintedTocBookmarks(extractedPages, segments, docId, pdf.numPages);
    tocSource = bookmarks.length > 0 ? "toc-page" : "none";
  }

  if (bookmarks.length === 0) {
    bookmarks = extractHeadingBookmarks(segments, docId);
    tocSource = bookmarks.length > 0 ? "heading" : "none";
  }

  onProgress?.({ phase: "thumbnail", currentPage: 1, totalPages: pdf.numPages });
  const coverUrl = await renderCoverThumbnail(pdf);

  await loadingTask.destroy();

  const totalWords = segments.reduce((sum, s) => sum + s.wordCount, 0);
  const estimatedMinutes = Math.max(1, Math.round(totalWords / 155));

  const record: PdfDocumentRecord = {
    id: docId,
    title: rawTitle || "Untitled Document",
    author: rawAuthor,
    fileName: file.name,
    fileSizeBytes: file.size,
    pageCount: pdf.numPages,
    wordCount: totalWords,
    estimatedMinutes,
    coverUrl,
    hasRawPdf: true,
    tocSource,
    addedAt: Date.now(),
    pages,
    segments,
    bookmarks,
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

  return { record, buffer };
}

export { pdfjsLib };

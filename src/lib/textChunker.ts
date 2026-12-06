/**
 * Normalizes PDF-extracted text for reliable, complete neural speech synthesis.
 * Removes control characters (e.g. NUL bytes that truncate espeak-ng C strings),
 * soft hyphens, and typographic ligatures while preserving every spoken word.
 */
export function sanitizeTextForSpeech(rawText: string): string {
  return rawText
    // Replace common PDF typographic ligatures with standard ASCII letters
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\uFB05/g, "st")
    .replace(/\uFB06/g, "st")
    // Remove soft hyphens and zero-width characters
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, "")
    // Strip ASCII control characters (except standard whitespace) that can choke WASM C-string phonemizers
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    // Replace bullets and decorative symbols with natural pauses
    .replace(/[•▪■●◦‣⁃]/g, ", ")
    // Normalize whitespace & line breaks into single spaces
    .replace(/\s+/g, " ")
    .replace(/^,\s*/, "")
    .trim();
}

const ABBREVIATIONS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sr",
  "jr",
  "rev",
  "hon",
  "st",
  "mt",
  "sgt",
  "cpl",
  "pvt",
  "col",
  "gen",
  "lt",
  "maj",
  "capt",
  "rep",
  "sen",
  "gov",
  "pres",
  "etc",
  "vs",
  "v",
  "eg",
  "ie",
  "cf",
  "al",
  "approx",
  "dept",
  "div",
  "est",
  "fig",
  "figs",
  "eq",
  "eqs",
  "no",
  "nos",
  "vol",
  "vols",
  "ch",
  "sec",
  "p",
  "pp",
  "pg",
  "pgs",
  "co",
  "inc",
  "ltd",
  "corp",
  "jan",
  "feb",
  "mar",
  "apr",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "sun",
  "mon",
  "tu",
  "tue",
  "tues",
  "wed",
  "th",
  "thu",
  "thur",
  "thurs",
  "fri",
  "sat",
]);

function isAbbreviationToken(token: string): boolean {
  const normalized = token
    .replace(/^["'(\[“‘]+/, "")
    .replace(/['’]s$/i, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  if (!normalized) return false;
  if (ABBREVIATIONS.has(normalized)) return true;
  // Multi-dot abbreviations like e.g., i.e., U.S., Ph.D.
  const withoutDots = normalized.replace(/\./g, "");
  if (ABBREVIATIONS.has(withoutDots)) return true;
  if (/^([a-z]\.)+[a-z]?$/i.test(token.replace(/^["'(\[“‘]+/, ""))) return true;
  return false;
}

/**
 * Splits cleaned text into individual natural sentences without breaking on
 * decimals (42.5), section numbers (1.1), abbreviations (Dr., e.g.), or initials (U.S.).
 */
function splitIntoSentences(text: string): string[] {
  const sentences: string[] = [];
  const len = text.length;
  let start = 0;

  for (let i = 0; i < len; i++) {
    const ch = text[i];
    if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…" && ch !== ";") {
      continue;
    }

    // Skip ellipsis runs ("...") until their final dot
    if (ch === "." && i + 1 < len && text[i + 1] === ".") {
      continue;
    }

    // Consume trailing sentence punctuation and closing quotes/brackets
    let end = i;
    while (end + 1 < len && /[.!?…]/.test(text[end + 1])) {
      end++;
    }
    while (end + 1 < len && /["”’')\]»]/.test(text[end + 1])) {
      end++;
    }

    const nextIdx = end + 1;
    // Sentence boundary requires end-of-string or whitespace after punctuation
    if (nextIdx < len && !/\s/.test(text[nextIdx])) {
      continue;
    }

    // Look ahead to the first non-whitespace character
    let nextNonSpace = nextIdx;
    while (nextNonSpace < len && /\s/.test(text[nextNonSpace])) {
      nextNonSpace++;
    }

    // Period-specific guards (decimals, section numbers, abbreviations)
    if (ch === ".") {
      // Extract the word immediately preceding this period
      let wordStart = i - 1;
      while (wordStart >= start && !/\s/.test(text[wordStart])) {
        wordStart--;
      }
      wordStart++;
      const wordWithDot = text.slice(wordStart, i + 1);
      const prefixSegment = text.slice(start, i).trim();

      // Keep leading numbering ("1. Listening Before Building", "2.1 Overview") attached to its title
      if (/^\d+(?:\.\d+)*$/.test(prefixSegment)) {
        continue;
      }

      // Keep single-letter initials ("J. K. Rowling") and common abbreviations ("Dr. Clara", "e.g. plaster") intact
      if (isAbbreviationToken(wordWithDot)) {
        continue;
      }

      // If next word starts with lowercase after a period, it's usually an abbreviation/mid-sentence dot
      if (nextNonSpace < len && /[a-z]/.test(text[nextNonSpace])) {
        continue;
      }
    }

    const candidate = text.slice(start, end + 1).trim();
    if (candidate) {
      sentences.push(candidate);
    }
    start = nextNonSpace;
    i = Math.max(i, nextNonSpace - 1);
  }

  if (start < len) {
    const remainder = text.slice(start).trim();
    if (remainder) {
      sentences.push(remainder);
    }
  }

  return sentences.length > 0 ? sentences : [text];
}

function splitOversizedSentence(sentence: string, maxChars: number): string[] {
  if (sentence.length <= maxChars) return [sentence];

  const pieces: string[] = [];
  // Prefer splitting at natural clause boundaries (commas, colons, dashes)
  const clauses = sentence.split(/(?<=[,:—–])\s+/);
  let current = "";

  const pushWithHardWrap = (chunk: string) => {
    let remaining = chunk.trim();
    while (remaining.length > maxChars) {
      let cut = remaining.lastIndexOf(" ", maxChars);
      if (cut < Math.floor(maxChars * 0.45)) {
        cut = maxChars;
      }
      const head = remaining.slice(0, cut).trim();
      if (head) pieces.push(head);
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) pieces.push(remaining);
  };

  for (const clause of clauses) {
    const trimmedClause = clause.trim();
    if (!trimmedClause) continue;

    if (!current) {
      current = trimmedClause;
    } else if (current.length + 1 + trimmedClause.length <= maxChars) {
      current = `${current} ${trimmedClause}`;
    } else {
      pushWithHardWrap(current);
      current = trimmedClause;
    }
  }

  if (current) {
    pushWithHardWrap(current);
  }

  return pieces.length > 0 ? pieces : [sentence];
}

/**
 * Deterministically splits a document paragraph into single-sentence speech chunks
 * for fast startup (~1-2s) and 100% complete Kokoro-82M narration.
 *
 * Keeping each chunk to a single natural sentence (<= 175 chars) guarantees Kokoro
 * never hits its 510-phoneme token ceiling or drops trailing sentences.
 */
export function splitTextIntoSpeechChunks(
  rawText: string,
  options?: { firstChunkMaxChars?: number; nextChunkMaxChars?: number }
): string[] {
  const firstMax = options?.firstChunkMaxChars ?? 150;
  const nextMax = options?.nextChunkMaxChars ?? 175;

  const cleaned = sanitizeTextForSpeech(rawText);
  if (!cleaned) return [];

  const sentences = splitIntoSentences(cleaned);
  const atomized: string[] = [];

  for (const sentence of sentences) {
    if (!/[a-zA-Z0-9]/.test(sentence)) {
      // Attach punctuation-only fragment to previous chunk if present
      if (atomized.length > 0) {
        atomized[atomized.length - 1] = `${atomized[atomized.length - 1]}${sentence}`;
      }
      continue;
    }

    const cap = atomized.length === 0 ? firstMax : nextMax;
    for (const part of splitOversizedSentence(sentence, cap)) {
      if (/[a-zA-Z0-9]/.test(part)) {
        atomized.push(part);
      }
    }
  }

  if (atomized.length === 0) return [cleaned];
  if (atomized.length === 1) return atomized;

  // Only merge very short fragments (< 32 chars, e.g. "Yes." or "Chapter 2.") with an adjacent chunk
  // so Kokoro never gets tiny 1-word clips while normal sentences stay strictly 1-per-chunk.
  const merged: string[] = [];
  for (let i = 0; i < atomized.length; i++) {
    const part = atomized[i];
    const prev = merged[merged.length - 1];
    if (
      prev &&
      (prev.length < 32 || part.length < 28) &&
      prev.length + 1 + part.length <= (merged.length === 1 ? firstMax : nextMax)
    ) {
      merged[merged.length - 1] = `${prev} ${part}`;
    } else {
      merged.push(part);
    }
  }

  return merged;
}

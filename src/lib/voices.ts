import { KokoroVoiceId, NarrationStyleId, VoiceId } from "../types";

export interface VoiceProfile {
  id: VoiceId;
  name: string;
  tone: string;
  description: string;
  sampleLine: string;
}

export interface KokoroVoiceProfile {
  id: KokoroVoiceId;
  name: string;
  accent: string;
  tone: string;
  description: string;
  sampleLine: string;
}

export interface NarrationStyleProfile {
  id: NarrationStyleId;
  label: string;
  promptStyle: string;
  description: string;
}

export const KOKORO_VOICES: KokoroVoiceProfile[] = [
  {
    id: "af_heart",
    name: "Heart",
    accent: "US English",
    tone: "Warm & Expressive",
    description: "Top-rated local neural narrator with natural cadence and gentle warmth for long documents.",
    sampleLine:
      "Clear acoustics begin long before the first note is played, shaped quietly by plaster, timber, and proportion.",
  },
  {
    id: "af_bella",
    name: "Bella",
    accent: "US English",
    tone: "Rich & Engaging",
    description: "Vivid, expressive storyteller that brings essays, histories, and chapters to life.",
    sampleLine:
      "Every chapter bookmark jumps straight to the exact paragraph, picking up right where you paused.",
  },
  {
    id: "af_nicole",
    name: "Nicole",
    accent: "US English",
    tone: "Soft & Calm",
    description: "Relaxed, low-fatigue headphone voice crafted for late-night and extended listening.",
    sampleLine:
      "Listening at your own tempo transforms dense research documents into an effortless daily walk.",
  },
  {
    id: "af_sarah",
    name: "Sarah",
    accent: "US English",
    tone: "Clear & Balanced",
    description: "Clean, articulate neutral delivery well-suited for textbooks, briefs, and technical guides.",
    sampleLine:
      "Persistent memory preserves every document's exact timestamp so switching between volumes never loses your place.",
  },
  {
    id: "am_michael",
    name: "Michael",
    accent: "US English",
    tone: "Steady & Grounded",
    description: "Measured baritone voice ideal for reports, monographs, and non-fiction.",
    sampleLine:
      "Across the North Atlantic ridge, soundings revealed submerged mountain chains taller than the Alps.",
  },
  {
    id: "am_fenrir",
    name: "Fenrir",
    accent: "US English",
    tone: "Deep & Authoritative",
    description: "Resonant documentary narrator with strong clarity and deliberate pacing.",
    sampleLine:
      "When the hull passes over a trench, the echo returns seconds later, tracing unseen valleys miles below.",
  },
  {
    id: "bf_emma",
    name: "Emma",
    accent: "UK English",
    tone: "Crisp & Refined",
    description: "Polished British narrator with crisp diction for literary prose and academic papers.",
    sampleLine:
      "A well-indexed table of contents turns any lengthy PDF into an interactive audio edition.",
  },
  {
    id: "bm_george",
    name: "George",
    accent: "UK English",
    tone: "Classic Documentary",
    description: "Distinguished British voice built for essays, biographies, and archival reading.",
    sampleLine:
      "Sound travels patiently through timber and stone, rewarding listeners who attend closely to its decay.",
  },
];

export const NATURAL_VOICES: VoiceProfile[] = [
  {
    id: "Kore",
    name: "Kore",
    tone: "Warm & Clear",
    description: "Balanced studio narrator with steady cadence and clear diction for long-form reading.",
    sampleLine:
      "Clear acoustics begin long before the first note is played, shaped quietly by plaster, timber, and proportion.",
  },
  {
    id: "Charon",
    name: "Charon",
    tone: "Deep & Calm",
    description: "Measured baritone voice suited for technical papers, essays, and evening listening.",
    sampleLine:
      "Across the North Atlantic ridge, soundings revealed submerged mountain chains taller than the Alps.",
  },
  {
    id: "Puck",
    name: "Puck",
    tone: "Crisp & Expressive",
    description: "Lively, articulated delivery that keeps dense reports and articles engaging.",
    sampleLine:
      "Every chapter bookmark jumps straight to the exact paragraph, picking up right where you paused.",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    tone: "Bright & Natural",
    description: "Effortless conversational tone with natural breathing and gentle pacing.",
    sampleLine:
      "Listening at your own tempo transforms thick research PDFs into an effortless daily walk.",
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    tone: "Rich & Authoritative",
    description: "Resonant documentary voice ideal for legal briefs, histories, and monographs.",
    sampleLine:
      "Persistent memory preserves every document's exact timestamp so switching between volumes never loses your place.",
  },
];

export const NARRATION_STYLES: NarrationStyleProfile[] = [
  {
    id: "audiobook",
    label: "Natural Audiobook",
    promptStyle: "Warm, natural audiobook narrator with steady pacing and clear articulation",
    description: "Smooth, unhurried literary cadence built for sustained listening.",
  },
  {
    id: "editorial",
    label: "Crisp Editorial",
    promptStyle: "Crisp, articulate documentary reader with clean phrasing and balanced intonation",
    description: "Clear journalistic precision for reports, essays, and briefs.",
  },
  {
    id: "academic",
    label: "Calm Academic",
    promptStyle: "Calm, thoughtful lecturer reading clearly with measured emphasis on key concepts",
    description: "Deliberate rhythm ideal for research papers and technical manuals.",
  },
  {
    id: "conversational",
    label: "Warm Conversational",
    promptStyle: "Relaxed, friendly, natural human speaking voice with effortless flow",
    description: "Approachable tone for newsletters, chapters, and notes.",
  },
];

export const SPEED_PRESETS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5];

export const DEFAULT_MEDIA_ARTWORK =
  "/src/assets/images/media_artwork_folio_1795921844768.jpg";

export function getNarrationStylePrompt(styleId: NarrationStyleId): string {
  return (
    NARRATION_STYLES.find((s) => s.id === styleId)?.promptStyle ??
    NARRATION_STYLES[0].promptStyle
  );
}

export function getVoiceProfile(voiceId: VoiceId): VoiceProfile {
  return NATURAL_VOICES.find((v) => v.id === voiceId) ?? NATURAL_VOICES[0];
}

export function getKokoroVoiceProfile(voiceId: KokoroVoiceId): KokoroVoiceProfile {
  return KOKORO_VOICES.find((v) => v.id === voiceId) ?? KOKORO_VOICES[0];
}

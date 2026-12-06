import { BookmarkItem, DocumentPage, PdfDocumentRecord, SpeechSegment } from "../types";

interface SampleChapter {
  title: string;
  level: number;
  pageNumber: number;
  paragraphs: string[];
}

function buildSampleDocument(params: {
  id: string;
  title: string;
  author: string;
  fileName: string;
  coverUrl: string;
  chapters: SampleChapter[];
  addedAt: number;
}): PdfDocumentRecord {
  const segments: SpeechSegment[] = [];
  const bookmarks: BookmarkItem[] = [];
  const pageMap = new Map<number, { first: number; last: number; words: number }>();

  let paragraphCounter = 0;

  for (let cIdx = 0; cIdx < params.chapters.length; cIdx++) {
    const chapter = params.chapters[cIdx];
    const headingSegIndex = segments.length;

    const headingWords = chapter.title.split(/\s+/).filter(Boolean).length;
    segments.push({
      index: headingSegIndex,
      pageNumber: chapter.pageNumber,
      paragraphIndex: paragraphCounter++,
      text: chapter.title,
      wordCount: headingWords,
      isHeading: true,
      headingLevel: chapter.level,
    });

    bookmarks.push({
      id: `${params.id}-bm-${cIdx}`,
      title: chapter.title,
      pageNumber: chapter.pageNumber,
      segmentIndex: headingSegIndex,
      level: chapter.level,
      source: "pdf-outline",
      createdAt: params.addedAt,
    });

    const recordPage = (pageNum: number, segIdx: number, words: number) => {
      const existing = pageMap.get(pageNum);
      if (!existing) {
        pageMap.set(pageNum, { first: segIdx, last: segIdx, words });
      } else {
        existing.last = segIdx;
        existing.words += words;
      }
    };

    recordPage(chapter.pageNumber, headingSegIndex, headingWords);

    for (const para of chapter.paragraphs) {
      const segIdx = segments.length;
      const words = para.split(/\s+/).filter(Boolean).length;
      segments.push({
        index: segIdx,
        pageNumber: chapter.pageNumber,
        paragraphIndex: paragraphCounter++,
        text: para,
        wordCount: words,
      });
      recordPage(chapter.pageNumber, segIdx, words);
    }
  }

  const pages: DocumentPage[] = Array.from(pageMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([pageNumber, info]) => ({
      pageNumber,
      wordCount: info.words,
      firstSegmentIndex: info.first,
      lastSegmentIndex: info.last,
    }));

  const totalWords = segments.reduce((sum, s) => sum + s.wordCount, 0);
  const estimatedMinutes = Math.max(1, Math.round(totalWords / 155));

  return {
    id: params.id,
    title: params.title,
    author: params.author,
    fileName: params.fileName,
    fileSizeBytes: totalWords * 42,
    pageCount: pages.length,
    wordCount: totalWords,
    estimatedMinutes,
    coverUrl: params.coverUrl,
    hasRawPdf: false,
    isSample: true,
    tocSource: "pdf-outline",
    addedAt: params.addedAt,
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
}

export function createStarterDocuments(): PdfDocumentRecord[] {
  const now = Date.now();

  const acousticsDoc = buildSampleDocument({
    id: "sample-architectural-acoustics",
    title: "The Architecture of Quiet Rooms",
    author: "Dr. Clara Lindholm",
    fileName: "the-architecture-of-quiet-rooms.pdf",
    coverUrl: "/src/assets/images/cover_architectural_acoustics_1795921843334.jpg",
    addedAt: now - 1000 * 60 * 60 * 5,
    chapters: [
      {
        title: "1. Listening Before Building",
        level: 0,
        pageNumber: 1,
        paragraphs: [
          "Every room possesses an acoustic temperament long before furniture or occupants arrive. Walk into an unfinished limestone hall and clap once: the returning decay tells you immediately whether the walls invite conversation or scatter every syllable into a bright, restless haze.",
          "Architectural acoustics is often misunderstood as the simple pursuit of silence. In reality, total silence feels unsettling to the human ear. What calm spaces achieve is controlled reverberation—a warm, legible envelope where voices travel effortlessly without harsh reflections.",
        ],
      },
      {
        title: "1.1 Early Reflections and Speech Clarity",
        level: 1,
        pageNumber: 2,
        paragraphs: [
          "Sound reaching a listener within the first fifty milliseconds reinforces the direct voice, lending presence and intimacy. Reflections arriving later blur consonants together and force speakers to raise their volume, creating the familiar fatigue of crowded glass-walled dining rooms.",
          "By angling ceiling coffers even six degrees off parallel, designers break flutter echoes without hanging heavy industrial baffles. Subtle plaster relief and slatted oak panels scatter high frequencies gently while keeping the visual rhythm of the room uncluttered.",
        ],
      },
      {
        title: "2. Material Memory: Plaster, Timber, and Wool",
        level: 0,
        pageNumber: 3,
        paragraphs: [
          "Porous natural materials absorb sound differently across the frequency spectrum. Heavy woven wool dampens sharp sibilance, whereas thin timber paneling mounted over an air cavity flexes microscopically to absorb low-frequency hum from city streets.",
          "Historic reading rooms achieved remarkable quiet using nothing more than lime plaster, tall bookshelves filled with uneven paper bindings, and cork flooring. Books act as natural quadratic diffusers, breaking planar sound waves across hundreds of varied spine depths.",
        ],
      },
      {
        title: "2.1 Designing the Contemporary Reading Studio",
        level: 1,
        pageNumber: 4,
        paragraphs: [
          "Modern hybrid workspaces demand acoustic boundaries that adapt throughout the day. Soft felt alcoves, double-glazed casements, and low-velocity air diffusers eliminate the mechanical drone that silently elevates cognitive load during deep study.",
          "When a room is tuned well, people lower their voices instinctively. Attention lingers longer on the page, spoken narration sounds close and unstrained, and the architecture recedes gracefully into the background of thought.",
        ],
      },
      {
        title: "3. Field Notes on Thresholds and Silence",
        level: 0,
        pageNumber: 5,
        paragraphs: [
          "The transition from street to interior matters as much as the sanctuary itself. A compressed vestibule lined in dark timber slows the visitor's stride and drops ambient street noise by twelve decibels before the inner door even opens.",
          "Great public libraries endure because they treat quiet as a shared civic commons—not an absence of life, but a generous container that lets every subtle idea be heard clearly.",
        ],
      },
    ],
  });

  const cartographyDoc = buildSampleDocument({
    id: "sample-oceanic-cartography",
    title: "Cartographies of the Deep Atlantic",
    author: "Henrik Solberg",
    fileName: "cartographies-of-the-deep-atlantic.pdf",
    coverUrl: "/src/assets/images/cover_oceanic_cartography_1795921845131.jpg",
    addedAt: now - 1000 * 60 * 60 * 24,
    chapters: [
      {
        title: "1. Sounding the Invisible Floor",
        level: 0,
        pageNumber: 1,
        paragraphs: [
          "For centuries, maps of the open ocean depicted vast, featureless plains of blue ink. Mariners knew the coastlines down to every hidden shoal, yet the floor three miles beneath their keels remained less charted than the near side of the moon.",
          "Everything changed when hydrographers began sending acoustic pings downward and timing their faint echoes. Suddenly, a flat abyss transformed into a dramatic landscape of volcanic ridges, fracture valleys, and sediment plains.",
        ],
      },
      {
        title: "2. The Mid-Atlantic Rift Valley",
        level: 0,
        pageNumber: 2,
        paragraphs: [
          "In the late nineteen-fifties, Marie Tharp painstakingly translated thousands of raw sonar profiles into hand-drawn physiographic diagrams. Tracing six trans-Atlantic transects side by side, she noticed a persistent V-shaped notch splitting the crest of the central ridge.",
          "That narrow rift valley proved that the ocean crust was steadily pulling apart, birthing new seafloor along a seam stretching more than ten thousand miles from the Arctic to the Southern Ocean.",
        ],
      },
      {
        title: "2.1 Reading Bathymetric Contours",
        level: 1,
        pageNumber: 3,
        paragraphs: [
          "Modern multibeam sonar sweeps wide swaths of terrain in a single pass, resolving hydrothermal spires and ancient underwater landslides with sub-meter clarity. Combined with satellite altimetry that measures tiny dips in sea surface height caused by subsea gravity, cartographers now see the ocean basins in three dimensions.",
          "Yet nearly three quarters of the deep seafloor still awaits high-resolution acoustic mapping—reminding us that the largest wilderness on Earth lies directly beneath the waves.",
        ],
      },
      {
        title: "3. Currents, Cables, and Acoustic Channels",
        level: 0,
        pageNumber: 4,
        paragraphs: [
          "Between six hundred and twelve hundred meters deep lies the sound fixing and ranging channel, a thermal waveguide where low-frequency acoustic waves bend gently inward and travel thousands of kilometers without striking either surface or seafloor.",
          "Along the quiet abyssal plains below, slender fiber-optic cables carry the world's daily correspondence, carefully routed around steep escarpments mapped by generations of patient oceanographers.",
        ],
      },
    ],
  });

  return [acousticsDoc, cartographyDoc];
}

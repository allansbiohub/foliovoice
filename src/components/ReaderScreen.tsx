import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkPlus,
  BookOpen,
  List,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Search,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { DownloadMenu } from "./DownloadMenu";
import { PdfPageCanvas } from "./PdfPageCanvas";
import { ReaderViewMode, SpeechSegment } from "../types";

const FONT_SIZE_CLASSES = {
  sm: "text-[15px]",
  md: "text-[17px]",
  lg: "text-[19px]",
  xl: "text-[22px]",
};

const LINE_HEIGHT_CLASSES = {
  compact: "leading-[1.6]",
  relaxed: "leading-[1.8]",
  airy: "leading-[2.0]",
};

const FONT_SIZE_ORDER = ["sm", "md", "lg", "xl"] as const;

export function ReaderScreen() {
  const {
    activeDocument,
    setActiveScreen,
    isPlaying,
    currentSegmentIndex,
    preferences,
    updatePreferences,
    playFromSegment,
    jumpToPage,
    jumpToBookmark,
    addUserBookmark,
    deleteBookmark,
    getActiveChapterTitle,
  } = useAudioPlayer();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [bookmarkFilter, setBookmarkFilter] = useState("");
  const [addingBookmark, setAddingBookmark] = useState(false);
  const [bmTitle, setBmTitle] = useState("");
  const [bmNote, setBmNote] = useState("");

  const activeSegmentElRef = useRef<HTMLDivElement | null>(null);

  const currentSeg = activeDocument?.segments[currentSegmentIndex] ?? null;
  const activePageNumber = currentSeg?.pageNumber ?? 1;

  // Auto-scroll smoothly to currently spoken segment
  useEffect(() => {
    if (!preferences.autoScroll) return;
    if (preferences.readerViewMode === "pdf") return;
    const el = activeSegmentElRef.current;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [currentSegmentIndex, preferences.autoScroll, preferences.readerViewMode]);

  const contentsBookmarks = useMemo(() => {
    if (!activeDocument) return [];
    const q = bookmarkFilter.trim().toLowerCase();
    return activeDocument.bookmarks
      .filter((b) => b.source !== "user")
      .filter((b) => !q || b.title.toLowerCase().includes(q));
  }, [activeDocument, bookmarkFilter]);

  const userBookmarks = useMemo(() => {
    if (!activeDocument) return [];
    const q = bookmarkFilter.trim().toLowerCase();
    return activeDocument.bookmarks
      .filter((b) => b.source === "user")
      .filter(
        (b) =>
          !q ||
          b.title.toLowerCase().includes(q) ||
          (b.note?.toLowerCase().includes(q) ?? false)
      )
      .sort((a, b) => a.segmentIndex - b.segmentIndex);
  }, [activeDocument, bookmarkFilter]);

  const activeContentsId = useMemo(() => {
    if (!activeDocument) return null;
    const structural = activeDocument.bookmarks
      .filter((b) => b.source !== "user")
      .sort((a, b) => a.segmentIndex - b.segmentIndex);
    let matched: string | null = null;
    for (const bm of structural) {
      if (bm.segmentIndex <= currentSegmentIndex) {
        matched = bm.id;
      } else {
        break;
      }
    }
    return matched;
  }, [activeDocument, currentSegmentIndex]);

  // Group segments by page for crisp editorial page breaks
  const segmentsByPage = useMemo(() => {
    if (!activeDocument) return [];
    const grouped: Array<{ pageNumber: number; items: SpeechSegment[] }> = [];
    for (const seg of activeDocument.segments) {
      const last = grouped[grouped.length - 1];
      if (last && last.pageNumber === seg.pageNumber) {
        last.items.push(seg);
      } else {
        grouped.push({ pageNumber: seg.pageNumber, items: [seg] });
      }
    }
    return grouped;
  }, [activeDocument]);

  if (!activeDocument) {
    return (
      <main className="max-w-[900px] mx-auto px-4 sm:px-6 py-24 pb-40 text-center">
        <BookOpen className="w-8 h-8 mx-auto text-[#8A909B] mb-3" />
        <h1 className="font-serif text-2xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
          No document open
        </h1>
        <p className="mt-2 text-sm text-[#5C616B] dark:text-[#98A1B0]">
          Select a PDF from your library or upload a new document to begin reading.
        </p>
        <button
          type="button"
          onClick={() => setActiveScreen("library")}
          className="mt-6 px-5 min-h-[44px] py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg transition-colors cursor-pointer"
        >
          Go to Library
        </button>
      </main>
    );
  }

  const tocSourceLabel =
    activeDocument.tocSource === "pdf-outline"
      ? "Extracted from PDF outline"
      : activeDocument.tocSource === "toc-page"
      ? "Parsed from contents page"
      : activeDocument.tocSource === "heading"
      ? "Generated from section headings"
      : "No contents list detected";

  const stepFontSize = (dir: -1 | 1) => {
    const idx = FONT_SIZE_ORDER.indexOf(preferences.readerFontSize);
    const next = FONT_SIZE_ORDER[Math.max(0, Math.min(FONT_SIZE_ORDER.length - 1, idx + dir))];
    updatePreferences({ readerFontSize: next });
  };

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    await addUserBookmark(bmTitle, bmNote);
    setBmTitle("");
    setBmNote("");
    setAddingBookmark(false);
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-[#E6E6E2] dark:border-[#232A35] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-[#141517] dark:text-[#F1F3F5]">
              Contents & Bookmarks
            </h2>
            <p className="text-[11px] text-[#6E747F] dark:text-[#8E98A8] mt-0.5">
              {tocSourceLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddingBookmark((v) => !v)}
            aria-label="Add personal bookmark"
            title="Bookmark current spot"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 inline-flex items-center justify-center rounded-md text-[#0F766E] dark:text-[#2DD4BF] hover:bg-[#0F766E]/10 dark:hover:bg-[#2DD4BF]/15 transition-colors cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4" />
          </button>
        </div>

        {/* Inline add bookmark form */}
        {addingBookmark && (
          <form
            onSubmit={handleSaveBookmark}
            className="p-3 rounded-lg bg-[#F8F8F6] dark:bg-[#1B212B] border border-[#E6E6E2] dark:border-[#2C3442] space-y-2"
          >
            <div className="text-[11px] font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0]">
              Saving spot at Page {activePageNumber}
            </div>
            <input
              type="text"
              value={bmTitle}
              onChange={(e) => setBmTitle(e.target.value)}
              placeholder="Bookmark label (optional)"
              className="w-full px-2.5 py-2 sm:py-1.5 text-base sm:text-xs bg-white dark:bg-[#141920] border border-[#E2E2DD] dark:border-[#2C3442] rounded-md text-[#141517] dark:text-[#F1F3F5] focus:outline-none focus:border-[#0F766E]"
            />
            <input
              type="text"
              value={bmNote}
              onChange={(e) => setBmNote(e.target.value)}
              placeholder="Short note (optional)"
              className="w-full px-2.5 py-2 sm:py-1.5 text-base sm:text-xs bg-white dark:bg-[#141920] border border-[#E2E2DD] dark:border-[#2C3442] rounded-md text-[#141517] dark:text-[#F1F3F5] focus:outline-none focus:border-[#0F766E]"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddingBookmark(false)}
                className="px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 sm:px-2.5 sm:py-1 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer"
              >
                Save Bookmark
              </button>
            </div>
          </form>
        )}

        {/* Filter chapters */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8A909B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={bookmarkFilter}
            onChange={(e) => setBookmarkFilter(e.target.value)}
            placeholder="Jump to chapter…"
            aria-label="Filter contents bookmarks"
            className="w-full pl-8 pr-2.5 py-2 sm:py-1.5 text-base sm:text-xs bg-[#F8F8F6] dark:bg-[#10141A] border border-[#E6E6E2] dark:border-[#262D38] rounded-md text-[#141517] dark:text-[#F1F3F5] placeholder:text-[#8A909B] focus:outline-none focus:border-[#0F766E]"
          />
        </div>

        {/* Mobile quick Follow Text toggle inside drawer */}
        {isMobile && (
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-[#5C616B] dark:text-[#98A1B0]">
              Follow Spoken Text
            </span>
            <button
              type="button"
              onClick={() =>
                updatePreferences({ autoScroll: !preferences.autoScroll })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                preferences.autoScroll
                  ? "bg-[#0F766E]/12 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                  : "bg-[#F4F4F1] dark:bg-[#222934] text-[#5C616B] dark:text-[#98A1B0]"
              }`}
            >
              {preferences.autoScroll ? "On" : "Off"}
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-5 pb-safe">
        {/* Table of Contents Tree */}
        <div>
          <div className="px-2 mb-1.5 text-[11px] font-medium text-[#6E747F] dark:text-[#8E98A8]">
            Contents ({contentsBookmarks.length})
          </div>
          {contentsBookmarks.length === 0 ? (
            <p className="px-2 py-2 text-xs text-[#7C828D] dark:text-[#7E8796]">
              {bookmarkFilter
                ? "No matching chapters."
                : "No contents list was embedded in this PDF. Use the bookmark button above to mark key pages."}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {contentsBookmarks.map((bm) => {
                const isActive = bm.id === activeContentsId;
                return (
                  <li key={bm.id}>
                    <button
                      type="button"
                      onClick={() => {
                        jumpToBookmark(activeDocument.id, bm, true);
                        setMobileDrawerOpen(false);
                      }}
                      style={{ paddingLeft: `${8 + bm.level * 12}px` }}
                      className={`w-full pr-2 py-2.5 sm:py-1.5 rounded-md text-left flex items-baseline justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#0F766E]/10 dark:bg-[#2DD4BF]/14 text-[#0F766E] dark:text-[#2DD4BF] font-medium"
                          : "text-[#2B2E34] dark:text-[#CBD2DC] hover:bg-[#F1F1EE] dark:hover:bg-[#1D2430]"
                      }`}
                    >
                      <span className="text-sm sm:text-xs leading-snug line-clamp-2">
                        {bm.title}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#7C828D] dark:text-[#848E9F] shrink-0">
                        {bm.pageNumber}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* User Saved Bookmarks */}
        <div className="pt-3 border-t border-[#EFEFEB] dark:border-[#232A35]">
          <div className="px-2 mb-1.5 text-[11px] font-medium text-[#6E747F] dark:text-[#8E98A8]">
            Saved Bookmarks ({userBookmarks.length})
          </div>
          {userBookmarks.length === 0 ? (
            <p className="px-2 py-1 text-xs text-[#7C828D] dark:text-[#7E8796]">
              Save any paragraph while listening to jump back later.
            </p>
          ) : (
            <ul className="space-y-1">
              {userBookmarks.map((bm) => (
                <li
                  key={bm.id}
                  className="group flex items-start justify-between gap-1.5 rounded-md hover:bg-[#F1F1EE] dark:hover:bg-[#1D2430] px-2 py-2 sm:py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      jumpToBookmark(activeDocument.id, bm, true);
                      setMobileDrawerOpen(false);
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-sm sm:text-xs font-medium text-[#141517] dark:text-[#F1F3F5] truncate">
                      <Bookmark className="w-3.5 h-3.5 sm:w-3 sm:h-3 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
                      <span className="truncate">{bm.title}</span>
                    </div>
                    {bm.note && (
                      <div className="text-xs sm:text-[11px] text-[#6E747F] dark:text-[#8E98A8] mt-0.5 line-clamp-2">
                        {bm.note}
                      </div>
                    )}
                    <div className="text-[11px] sm:text-[10px] font-mono tabular-nums text-[#7C828D] mt-0.5">
                      Page {bm.pageNumber}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteBookmark(activeDocument.id, bm.id)}
                    aria-label={`Delete bookmark ${bm.title}`}
                    className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 inline-flex items-center justify-center text-[#8A909B] hover:text-[#DC2626] opacity-80 sm:opacity-60 group-hover:opacity-100 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );

  const renderTranscriptPane = () => (
    <div className="flex-1 overflow-y-auto px-4 sm:px-10 py-6 sm:py-8 pb-44 md:pb-36">
      <div className="max-w-[68ch] mx-auto">
        {/* Document editorial header */}
        <header className="pb-5 sm:pb-6 mb-6 sm:mb-8 border-b border-[#E6E6E2] dark:border-[#232A35]">
          <h1 className="font-serif text-xl sm:text-3xl font-semibold tracking-tight text-[#141517] dark:text-[#F1F3F5] leading-tight [text-wrap:balance]">
            {activeDocument.title}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[#5C616B] dark:text-[#98A1B0]">
            <span>{activeDocument.author}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeDocument.pageCount} pages
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeDocument.wordCount.toLocaleString()} words
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="w-full sm:w-auto text-[11px] sm:text-sm">
              Tap any paragraph to listen from there
            </span>
          </div>
        </header>

        {/* Pages & clickable paragraphs */}
        <div className="space-y-8 sm:space-y-10">
          {segmentsByPage.map((pageGroup) => (
            <section key={pageGroup.pageNumber} className="space-y-3.5 sm:space-y-4">
              <div className="flex items-center gap-3 pt-2">
                <span className="text-[11px] font-mono tabular-nums text-[#7C828D] dark:text-[#848E9F] whitespace-nowrap">
                  Page {pageGroup.pageNumber}
                </span>
                <div className="h-px flex-1 bg-[#EAEAE5] dark:bg-[#232A35]" />
              </div>

              <div
                className={`font-serif space-y-3.5 sm:space-y-4 ${
                  FONT_SIZE_CLASSES[preferences.readerFontSize]
                } ${LINE_HEIGHT_CLASSES[preferences.readerLineHeight]}`}
              >
                {pageGroup.items.map((seg) => {
                  const isActive = seg.index === currentSegmentIndex;
                  return (
                    <div
                      key={seg.index}
                      ref={isActive ? activeSegmentElRef : null}
                      role="button"
                      tabIndex={0}
                      onClick={() => playFromSegment(seg.index, 0)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          playFromSegment(seg.index, 0);
                        }
                      }}
                      className={`group relative rounded-lg px-2.5 sm:px-3.5 py-2.5 -mx-2.5 sm:-mx-3.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                        isActive
                          ? "bg-[#0F766E]/[0.09] dark:bg-[#2DD4BF]/[0.12] text-[#141517] dark:text-[#F8FAFC]"
                          : "text-[#272A30] dark:text-[#D5DAE2] hover:bg-[#EFEFEB]/75 dark:hover:bg-[#19202A] active:bg-[#EFEFEB] dark:active:bg-[#1E2633]"
                      }`}
                    >
                      {isActive && (
                        <div className="flex items-center gap-1.5 text-[11px] font-sans font-medium text-[#0F766E] dark:text-[#2DD4BF] mb-1">
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{isPlaying ? "Speaking now" : "Current position"}</span>
                        </div>
                      )}

                      {seg.isHeading ? (
                        <h2
                          className={`font-semibold text-[#141517] dark:text-[#F1F3F5] tracking-tight ${
                            seg.headingLevel === 0
                              ? "text-[1.3em] sm:text-[1.35em] mt-2"
                              : "text-[1.12em] sm:text-[1.15em] mt-1"
                          }`}
                        >
                          {seg.text}
                        </h2>
                      ) : (
                        <p>{seg.text}</p>
                      )}

                      {!isActive && (
                        <span
                          aria-hidden="true"
                          className="hidden sm:inline-flex items-center gap-1 text-[11px] font-sans text-[#0F766E] dark:text-[#2DD4BF] opacity-0 group-hover:opacity-100 transition-opacity mt-1"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Listen from here
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );

  const chapterTitle = getActiveChapterTitle(activeDocument, currentSegmentIndex);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Contextual Reader Workspace Sub-toolbar */}
      <div className="shrink-0 bg-white dark:bg-[#151A21] border-b border-[#E6E6E2] dark:border-[#232A35] px-3 sm:px-6 min-h-12 py-1.5 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Desktop sidebar toggle */}
          <button
            type="button"
            onClick={() => setSidebarOpen((o) => !o)}
            aria-label={sidebarOpen ? "Hide contents sidebar" : "Show contents sidebar"}
            className="hidden lg:inline-flex p-1.5 rounded-md text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          {/* Mobile contents drawer trigger */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open contents and bookmarks"
            className="lg:hidden inline-flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-lg text-xs font-medium text-[#141517] dark:text-[#F1F3F5] bg-[#F4F4F1] dark:bg-[#222934] shrink-0 cursor-pointer"
          >
            <List className="w-4 h-4" />
            <span>Contents</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 text-xs sm:text-sm min-w-0">
            <span className="font-medium text-[#141517] dark:text-[#F1F3F5] truncate max-w-[200px] md:max-w-[280px]">
              {activeDocument.title}
            </span>
            {chapterTitle && (
              <>
                <span aria-hidden="true" className="text-[#9AA0AC] hidden md:inline">
                  /
                </span>
                <span className="text-[#5C616B] dark:text-[#98A1B0] truncate hidden md:inline max-w-[240px]">
                  {chapterTitle}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right Reader View Controls */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* View Mode Segmented Switch */}
          <div className="flex items-center gap-0.5 p-0.5 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg">
            {(
              [
                { id: "transcript", label: "Transcript" },
                { id: "pdf", label: "Page" },
                { id: "split", label: "Split" },
              ] as Array<{ id: ReaderViewMode; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => updatePreferences({ readerViewMode: mode.id })}
                className={`px-2.5 min-h-[34px] sm:min-h-0 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode.id === "split" ? "hidden xl:inline-flex" : ""
                } ${
                  preferences.readerViewMode === mode.id
                    ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                    : "text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5]"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Font size +/- (now available on iPhone too!) */}
          {preferences.readerViewMode !== "pdf" && (
            <div className="flex items-center border border-[#E6E6E2] dark:border-[#262D38] rounded-lg sm:rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => stepFontSize(-1)}
                aria-label="Decrease text size"
                className="min-w-[34px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stepFontSize(1)}
                aria-label="Increase text size"
                className="min-w-[34px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] border-l border-[#E6E6E2] dark:border-[#262D38] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Auto-scroll toggle (Desktop; available inside mobile Contents drawer too) */}
          <button
            type="button"
            onClick={() =>
              updatePreferences({ autoScroll: !preferences.autoScroll })
            }
            className={`hidden md:inline-flex px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              preferences.autoScroll
                ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
                : "text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35]"
            }`}
          >
            Follow Text
          </button>

          {/* Download PDF / Audio / Transcript */}
          <DownloadMenu
            document={activeDocument}
            variant="button"
            align="right"
            showChapterAudio
            hideLabelOnMobile
          />
        </div>
      </div>

      {/* Main Two-Pane Reading Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop Collapsible Contents & Bookmarks Sidebar */}
        {sidebarOpen && (
          <aside className="hidden lg:flex flex-col w-[276px] shrink-0 bg-white dark:bg-[#151A21] border-r border-[#E6E6E2] dark:border-[#232A35] pb-20">
            {renderSidebarContent(false)}
          </aside>
        )}

        {/* Mobile Contents Drawer */}
        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-[60] flex">
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-[86vw] max-w-80 bg-white dark:bg-[#151A21] h-full flex flex-col shadow-xl pt-safe">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E6E6E2] dark:border-[#232A35]">
                <span className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5]">
                  Document Navigation
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close contents drawer"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-full text-[#5C616B] dark:text-[#98A1B0]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderSidebarContent(true)}</div>
            </aside>
          </div>
        )}

        {/* Reading Surface(s) */}
        {preferences.readerViewMode === "transcript" && renderTranscriptPane()}

        {preferences.readerViewMode === "pdf" && (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <PdfPageCanvas
              document={activeDocument}
              pageNumber={activePageNumber}
              onPageChange={(p) => jumpToPage(p)}
              activeSegmentIndex={currentSegmentIndex}
              onSelectSegment={(idx) => playFromSegment(idx, 0)}
            />
          </div>
        )}

        {preferences.readerViewMode === "split" && (
          <div className="flex-1 grid grid-cols-1 xl:grid-cols-2 min-w-0 divide-x divide-[#E6E6E2] dark:divide-[#232A35]">
            <div className="min-h-0 overflow-hidden flex flex-col">
              <PdfPageCanvas
                document={activeDocument}
                pageNumber={activePageNumber}
                onPageChange={(p) => jumpToPage(p)}
                activeSegmentIndex={currentSegmentIndex}
                onSelectSegment={(idx) => playFromSegment(idx, 0)}
              />
            </div>
            <div className="min-h-0 flex flex-col overflow-hidden">
              {renderTranscriptPane()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

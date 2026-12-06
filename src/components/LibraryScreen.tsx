import React, { useMemo, useRef, useState } from "react";
import {
  BookOpen,
  FileText,
  HardDrive,
  Play,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { DownloadMenu } from "./DownloadMenu";
import {
  formatDurationVerbose,
  formatFileSize,
  formatRelativeTime,
} from "../lib/format";

type SortKey = "recent" | "title" | "progress";

interface LibraryScreenProps {
  onOpenDriveImport: () => void;
}

export function LibraryScreen({ onOpenDriveImport }: LibraryScreenProps) {
  const {
    documents,
    activeDocument,
    isPlaying,
    uploadPdfFile,
    uploadProgress,
    uploadError,
    clearUploadError,
    selectDocument,
    deleteDocument,
    getActiveChapterTitle,
  } = useAudioPlayer();

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("recent");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const continueDoc = useMemo(() => {
    const withProgress = documents
      .filter((d) => d.progress.lastPlayedAt !== null)
      .sort(
        (a, b) => (b.progress.lastPlayedAt ?? 0) - (a.progress.lastPlayedAt ?? 0)
      );
    return withProgress[0] ?? activeDocument ?? documents[0] ?? null;
  }, [documents, activeDocument]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? documents.filter(
          (d) =>
            d.title.toLowerCase().includes(q) ||
            d.author.toLowerCase().includes(q) ||
            d.fileName.toLowerCase().includes(q)
        )
      : [...documents];

    list.sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "progress")
        return b.progress.progressPercent - a.progress.progressPercent;
      const aTime = a.progress.lastPlayedAt ?? a.addedAt;
      const bTime = b.progress.lastPlayedAt ?? b.addedAt;
      return bTime - aTime;
    });

    return list;
  }, [documents, searchQuery, sortBy]);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await uploadPdfFile(file);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      await uploadPdfFile(file);
    }
  };

  const getUploadPhaseLabel = () => {
    if (!uploadProgress) return "";
    if (uploadProgress.phase === "loading") return "Opening PDF structure…";
    if (uploadProgress.phase === "extracting") {
      return `Extracting text · page ${uploadProgress.currentPage} of ${uploadProgress.totalPages}`;
    }
    if (uploadProgress.phase === "bookmarks")
      return "Detecting table of contents and bookmarks…";
    return "Rendering cover preview…";
  };

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-44 md:pb-32 space-y-8 sm:space-y-10">
      {/* Focal Section: Continue Listening + Upload Dropzone */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Dominant Visual Anchor: Resume Current Volume */}
        {continueDoc ? (
          <div className="lg:col-span-7 bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl p-4 sm:p-7 flex flex-col sm:flex-row gap-4 sm:gap-6 items-stretch">
            {/* Desktop tall cover (sm+) */}
            <div className="hidden sm:block w-36 aspect-[3/4] rounded-lg overflow-hidden bg-[#ECECE8] dark:bg-[#1D232D] border border-[#E2E2DD] dark:border-[#2C3442] shrink-0">
              {continueDoc.coverUrl ? (
                <img
                  src={continueDoc.coverUrl}
                  alt={continueDoc.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center text-[#5C616B]">
                  <FileText className="w-7 h-7 mb-2 opacity-60" />
                  <span className="text-[11px] font-mono">PDF</span>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
              {/* Mobile compact cover + title row (< sm) */}
              <div className="flex sm:block gap-3.5 items-start">
                <div className="sm:hidden w-20 aspect-[3/4] rounded-lg overflow-hidden bg-[#ECECE8] dark:bg-[#1D232D] border border-[#E2E2DD] dark:border-[#2C3442] shrink-0">
                  {continueDoc.coverUrl ? (
                    <img
                      src={continueDoc.coverUrl}
                      alt={continueDoc.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center text-[#5C616B]">
                      <FileText className="w-6 h-6 mb-1 opacity-60" />
                      <span className="text-[10px] font-mono">PDF</span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] mb-1 sm:mb-2">
                    {continueDoc.progress.lastPlayedAt
                      ? `Resume · ${formatRelativeTime(
                          continueDoc.progress.lastPlayedAt
                        )}`
                      : "Ready to listen"}
                  </div>
                  <h1 className="font-serif text-xl sm:text-[28px] font-semibold tracking-tight text-[#141517] dark:text-[#F1F3F5] leading-tight [text-wrap:balance]">
                    {continueDoc.title}
                  </h1>
                  <div className="mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-[#5C616B] dark:text-[#98A1B0]">
                    <span>{continueDoc.author}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      p. {continueDoc.progress.pageNumber}/{continueDoc.pageCount}
                    </span>
                    <span aria-hidden="true" className="hidden sm:inline">
                      ·
                    </span>
                    <span className="hidden sm:inline">
                      {continueDoc.bookmarks.length} bookmark
                      {continueDoc.bookmarks.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {getActiveChapterTitle(
                    continueDoc,
                    continueDoc.progress.segmentIndex
                  ) && (
                    <p className="mt-2 sm:mt-3 text-xs sm:text-sm text-[#3F444D] dark:text-[#C5CBD6] truncate">
                      Current section:{" "}
                      <span className="font-medium text-[#141517] dark:text-[#F1F3F5]">
                        {getActiveChapterTitle(
                          continueDoc,
                          continueDoc.progress.segmentIndex
                        )}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#5C616B] dark:text-[#98A1B0] mb-1.5 font-mono tabular-nums">
                    <span>{continueDoc.progress.progressPercent}% listened</span>
                    <span>
                      ~{Math.max(
                        1,
                        Math.round(
                          continueDoc.estimatedMinutes *
                            (1 - continueDoc.progress.progressPercent / 100)
                        )
                      )}{" "}
                      min left
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#EFEFEB] dark:bg-[#232A35] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] rounded-full transition-all duration-300"
                      style={{ width: `${continueDoc.progress.progressPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      selectDocument(continueDoc.id, {
                        autoPlay: true,
                        openReader: true,
                      })
                    }
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0F766E]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {activeDocument?.id === continueDoc.id && isPlaying
                        ? "Open Reader"
                        : continueDoc.progress.progressPercent > 0
                        ? "Resume Listening"
                        : "Start Listening"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      selectDocument(continueDoc.id, {
                        autoPlay: false,
                        openReader: true,
                      })
                    }
                    className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 min-h-[44px] py-2.5 text-sm font-medium text-[#141517] dark:text-[#F1F3F5] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Read</span>
                  </button>

                  <DownloadMenu
                    document={continueDoc}
                    variant="button"
                    align="left"
                    showChapterAudio
                    hideLabelOnMobile
                  />
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`${
            continueDoc ? "lg:col-span-5" : "lg:col-span-12"
          } bg-white dark:bg-[#151A21] border border-dashed rounded-xl p-4 sm:p-7 flex flex-col justify-between transition-colors ${
            isDragging
              ? "border-[#0F766E] dark:border-[#2DD4BF] bg-[#0F766E]/[0.04] dark:bg-[#2DD4BF]/[0.06]"
              : "border-[#D4D4CE] dark:border-[#323B49]"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileSelect}
            className="hidden"
          />

          <div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#F4F4F1] dark:bg-[#1F2631] flex items-center justify-center text-[#0F766E] dark:text-[#2DD4BF] mb-3 sm:mb-4">
              <Upload className="w-5 h-5" />
            </div>
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#141517] dark:text-[#F1F3F5] [text-wrap:balance]">
              Add a PDF to your reading shelf
            </h2>
            <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm text-[#5C616B] dark:text-[#98A1B0] leading-relaxed">
              Select or drop any PDF to extract clean text, generate interactive
              table of contents bookmarks, and listen in a natural voice.
            </p>
          </div>

          <div className="mt-5 sm:mt-6">
            {uploadProgress ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#141517] dark:text-[#F1F3F5]">
                  <span>{getUploadPhaseLabel()}</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(
                      (uploadProgress.currentPage /
                        Math.max(1, uploadProgress.totalPages)) *
                        100
                    )}
                    %
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#EFEFEB] dark:bg-[#232A35] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-150"
                    style={{
                      width: `${Math.round(
                        (uploadProgress.currentPage /
                          Math.max(1, uploadProgress.totalPages)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-3 text-xs sm:text-sm font-medium text-[#141517] dark:text-[#F1F3F5] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>From Device</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenDriveImport}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-3 text-xs sm:text-sm font-medium text-[#0F766E] dark:text-[#2DD4BF] bg-[#0F766E]/10 dark:bg-[#2DD4BF]/12 hover:bg-[#0F766E]/15 dark:hover:bg-[#2DD4BF]/18 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <HardDrive className="w-4 h-4 shrink-0" />
                  <span>Google Drive</span>
                </button>
              </div>
            )}

            {uploadError && (
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={clearUploadError}
                  aria-label="Dismiss upload error"
                  className="p-1 hover:opacity-75 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Library Shelf Controls */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 pb-4 border-b border-[#E6E6E2] dark:border-[#232A35]">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
              Your Reading Library
            </h2>
            <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5 tabular-nums">
              {documents.length} document{documents.length === 1 ? "" : "s"} stored
              with persistent playback positions
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
            {/* Search input (16px on mobile to prevent iOS Safari focus zoom) */}
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-[#7C828D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter documents…"
                aria-label="Filter library documents"
                className="w-full sm:w-56 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-lg text-[#141517] dark:text-[#F1F3F5] placeholder:text-[#8A909B] focus:outline-none focus:border-[#0F766E] dark:focus:border-[#2DD4BF]"
              />
            </div>

            {/* Sort segmented control */}
            <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg">
              {(
                [
                  { id: "recent", label: "Recent" },
                  { id: "title", label: "Title" },
                  { id: "progress", label: "Progress" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`min-h-[36px] sm:min-h-0 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortBy === opt.id
                      ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                      : "text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Documents Grid */}
        {filteredDocuments.length === 0 ? (
          <div className="py-16 text-center bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl px-4">
            <p className="text-sm text-[#5C616B] dark:text-[#98A1B0]">
              {searchQuery
                ? `No documents matching "${searchQuery}".`
                : "Your library is empty. Upload a PDF to begin listening."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredDocuments.map((doc) => {
              const isCurrent = activeDocument?.id === doc.id;
              return (
                <article
                  key={doc.id}
                  className={`group bg-white dark:bg-[#151A21] border rounded-xl p-3.5 sm:p-4 flex gap-3.5 sm:gap-4 transition-colors ${
                    isCurrent
                      ? "border-[#0F766E] dark:border-[#2DD4BF]"
                      : "border-[#E6E6E2] dark:border-[#262D38] hover:border-[#C9C9C2] dark:hover:border-[#3A4454]"
                  }`}
                >
                  {/* Cover 3:4 */}
                  <button
                    type="button"
                    onClick={() =>
                      selectDocument(doc.id, {
                        autoPlay: false,
                        openReader: true,
                      })
                    }
                    className="w-20 sm:w-24 aspect-[3/4] rounded-md overflow-hidden bg-[#ECECE8] dark:bg-[#1D232D] border border-[#E2E2DD] dark:border-[#2C3442] shrink-0 cursor-pointer"
                  >
                    {doc.coverUrl ? (
                      <img
                        src={doc.coverUrl}
                        alt={doc.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#5C616B] dark:text-[#98A1B0]">
                        <FileText className="w-5 h-5 mb-1 opacity-60" />
                        <span className="text-[10px] font-mono">PDF</span>
                      </div>
                    )}
                  </button>

                  {/* Details */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            selectDocument(doc.id, {
                              autoPlay: false,
                              openReader: true,
                            })
                          }
                          className="text-left font-serif text-base font-semibold text-[#141517] dark:text-[#F1F3F5] leading-snug line-clamp-2 hover:text-[#0F766E] dark:hover:text-[#2DD4BF] transition-colors cursor-pointer"
                        >
                          {doc.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteDocument(doc.id)}
                          aria-label={`Remove ${doc.title}`}
                          title="Remove from library"
                          className="min-w-[36px] min-h-[36px] -mr-2 -mt-1.5 sm:mr-0 sm:mt-0 sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 inline-flex items-center justify-center text-[#8A909B] hover:text-[#DC2626] dark:hover:text-[#F87171] opacity-80 sm:opacity-60 group-hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        </button>
                      </div>

                      <div className="mt-1 text-xs text-[#5C616B] dark:text-[#98A1B0] truncate">
                        {doc.author}
                      </div>

                      <div className="mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6E747F] dark:text-[#8E98A8] font-mono tabular-nums">
                        <span>{doc.pageCount} pp.</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.estimatedMinutes} min</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.bookmarks.length} marks</span>
                        {!doc.isSample && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatFileSize(doc.fileSizeBytes)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-3.5 sm:mt-4 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0]">
                        <span>
                          {doc.progress.progressPercent > 0
                            ? `p. ${doc.progress.pageNumber} · ${doc.progress.progressPercent}%`
                            : "Unopened"}
                        </span>
                        {doc.progress.totalListenedSeconds > 0 && (
                          <span>
                            {formatDurationVerbose(
                              doc.progress.totalListenedSeconds
                            )}
                          </span>
                        )}
                      </div>
                      <div className="h-1 w-full bg-[#EFEFEB] dark:bg-[#232A35] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] dark:bg-[#2DD4BF] rounded-full"
                          style={{ width: `${doc.progress.progressPercent}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              selectDocument(doc.id, {
                                autoPlay: true,
                                openReader: true,
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-0 px-3.5 sm:px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>
                              {doc.progress.progressPercent > 0
                                ? "Resume"
                                : "Listen"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              selectDocument(doc.id, {
                                autoPlay: false,
                                openReader: true,
                              })
                            }
                            className="min-h-[38px] sm:min-h-0 px-3.5 sm:px-3 py-1.5 text-xs font-medium text-[#141517] dark:text-[#D5DAE2] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Open
                          </button>
                        </div>

                        <DownloadMenu
                          document={doc}
                          variant="icon"
                          align="right"
                        />
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

import React, { useMemo } from "react";
import { Clock, Play, RotateCcw, Trash2 } from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import {
  formatClock,
  formatDurationVerbose,
  formatRelativeTime,
} from "../lib/format";

export function HistoryScreen() {
  const {
    documents,
    history,
    selectDocument,
    playFromSegment,
    resetDocumentProgress,
    clearHistory,
    setActiveScreen,
    getActiveChapterTitle,
  } = useAudioPlayer();

  const totalListenedSeconds = useMemo(
    () =>
      documents.reduce(
        (sum, d) => sum + (d.progress.totalListenedSeconds || 0),
        0
      ),
    [documents]
  );

  const startedDocs = useMemo(
    () =>
      documents
        .filter((d) => d.progress.lastPlayedAt !== null || d.progress.progressPercent > 0)
        .sort(
          (a, b) => (b.progress.lastPlayedAt ?? 0) - (a.progress.lastPlayedAt ?? 0)
        ),
    [documents]
  );

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-44 md:pb-32 space-y-8 sm:space-y-10">
      {/* Header & Summary Strip */}
      <header className="pb-5 sm:pb-6 border-b border-[#E6E6E2] dark:border-[#232A35]">
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#141517] dark:text-[#F1F3F5]">
          Listening History & Resume Memory
        </h1>
        <p className="mt-1.5 text-sm text-[#5C616B] dark:text-[#98A1B0]">
          Every document remembers its exact paragraph and timestamp across
          sessions and PDF switches.
        </p>

        <div className="mt-5 sm:mt-6 grid grid-cols-3 gap-3 sm:gap-6 pt-4 sm:pt-5 border-t border-[#EFEFEB] dark:border-[#1E242E]">
          <div>
            <div className="text-[11px] sm:text-xs text-[#6E747F] dark:text-[#8E98A8]">
              Listened
            </div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#141517] dark:text-[#F1F3F5]">
              {formatDurationVerbose(totalListenedSeconds)}
            </div>
          </div>
          <div>
            <div className="text-[11px] sm:text-xs text-[#6E747F] dark:text-[#8E98A8]">
              Saved Spots
            </div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#141517] dark:text-[#F1F3F5]">
              {startedDocs.length} / {documents.length}
            </div>
          </div>
          <div>
            <div className="text-[11px] sm:text-xs text-[#6E747F] dark:text-[#8E98A8]">
              Sessions
            </div>
            <div className="mt-1 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#141517] dark:text-[#F1F3F5]">
              {history.length}
            </div>
          </div>
        </div>
      </header>

      {/* Per-Document Saved Resume Positions */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
            Saved Document Positions
          </h2>
          <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5">
            Switch freely between PDFs—each volume retains its exact listening spot.
          </p>
        </div>

        <div className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl overflow-hidden">
          {documents.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#5C616B] dark:text-[#98A1B0]">
              No documents in your library yet.
            </div>
          ) : (
            <>
              {/* Mobile Stacked Document Positions (< sm) */}
              <ul className="sm:hidden divide-y divide-[#EFEFEB] dark:divide-[#202631]">
                {documents.map((doc) => {
                  const section = getActiveChapterTitle(
                    doc,
                    doc.progress.segmentIndex
                  );
                  return (
                    <li key={doc.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-[#141517] dark:text-[#F1F3F5] leading-snug">
                            {doc.title}
                          </div>
                          <div className="text-xs text-[#6E747F] dark:text-[#8E98A8] mt-0.5 truncate">
                            {section || doc.author}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-medium tabular-nums text-[#0F766E] dark:text-[#2DD4BF] shrink-0">
                          {doc.progress.progressPercent}%
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0]">
                        <span>
                          Page {doc.progress.pageNumber}/{doc.pageCount}
                          {doc.progress.timeInSegment > 0
                            ? ` · +${formatClock(doc.progress.timeInSegment)}`
                            : ""}
                        </span>
                        {doc.progress.totalListenedSeconds > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatDurationVerbose(
                                doc.progress.totalListenedSeconds
                              )}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            selectDocument(doc.id, {
                              autoPlay: true,
                              openReader: true,
                            })
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs font-medium text-white bg-[#0F766E] active:bg-[#0D655E] rounded-lg"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>
                            {doc.progress.progressPercent > 0
                              ? "Resume"
                              : "Listen"}
                          </span>
                        </button>
                        {doc.progress.progressPercent > 0 && (
                          <button
                            type="button"
                            onClick={() => resetDocumentProgress(doc.id)}
                            aria-label={`Reset progress for ${doc.title}`}
                            className="min-w-[44px] min-h-[40px] inline-flex items-center justify-center text-[#7C828D] bg-[#F4F4F1] dark:bg-[#222934] rounded-lg"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop / Tablet Data Table (sm+) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6E6E2] dark:border-[#232A35] text-xs font-medium text-[#6E747F] dark:text-[#8E98A8]">
                      <th className="py-3 px-4">Document</th>
                      <th className="py-3 px-4">Saved Position</th>
                      <th className="py-3 px-4 text-right">Progress</th>
                      <th className="py-3 px-4 text-right">Listened</th>
                      <th className="py-3 px-4 text-right hidden md:table-cell">
                        Last Active
                      </th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEFEB] dark:divide-[#202631] text-sm">
                    {documents.map((doc) => {
                      const section = getActiveChapterTitle(
                        doc,
                        doc.progress.segmentIndex
                      );
                      return (
                        <tr
                          key={doc.id}
                          className="hover:bg-[#F8F8F6] dark:hover:bg-[#1A202A] transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-[#141517] dark:text-[#F1F3F5]">
                              {doc.title}
                            </div>
                            <div className="text-xs text-[#6E747F] dark:text-[#8E98A8]">
                              {doc.author}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="text-xs font-mono tabular-nums text-[#141517] dark:text-[#E2E6EC]">
                              Page {doc.progress.pageNumber} of {doc.pageCount}
                              {doc.progress.timeInSegment > 0
                                ? ` · +${formatClock(doc.progress.timeInSegment)}`
                                : ""}
                            </div>
                            {section && (
                              <div className="text-xs text-[#6E747F] dark:text-[#8E98A8] truncate max-w-[240px]">
                                {section}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#141517] dark:text-[#F1F3F5]">
                            {doc.progress.progressPercent}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#5C616B] dark:text-[#98A1B0]">
                            {formatDurationVerbose(doc.progress.totalListenedSeconds)}
                          </td>
                          <td className="py-3.5 px-4 text-right text-xs text-[#5C616B] dark:text-[#98A1B0] hidden md:table-cell whitespace-nowrap">
                            {formatRelativeTime(doc.progress.lastPlayedAt)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  selectDocument(doc.id, {
                                    autoPlay: true,
                                    openReader: true,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md transition-colors cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>
                                  {doc.progress.progressPercent > 0
                                    ? "Resume"
                                    : "Listen"}
                                </span>
                              </button>
                              {doc.progress.progressPercent > 0 && (
                                <button
                                  type="button"
                                  onClick={() => resetDocumentProgress(doc.id)}
                                  title="Reset to Page 1"
                                  aria-label={`Reset progress for ${doc.title}`}
                                  className="p-1.5 text-[#7C828D] hover:text-[#141517] dark:hover:text-[#F1F3F5] rounded-md cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Chronological Session Timeline */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#141517] dark:text-[#F1F3F5]">
              Recent Listening Sessions
            </h2>
            <p className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5">
              Chronological playback checkpoints stored locally in your browser.
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-medium text-[#5C616B] dark:text-[#98A1B0] hover:text-[#DC2626] dark:hover:text-[#F87171] border border-[#E6E6E2] dark:border-[#262D38] rounded-lg sm:rounded-md transition-colors shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Log</span>
            </button>
          )}
        </div>

        <div className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl overflow-hidden">
          {history.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <Clock className="w-6 h-6 mx-auto text-[#8A909B] mb-2" />
              <p className="text-sm text-[#5C616B] dark:text-[#98A1B0]">
                Start listening to any PDF to record session checkpoints here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFEFEB] dark:divide-[#202631]">
              {history.map((entry) => {
                const targetDoc = documents.find(
                  (d) => d.id === entry.documentId
                );
                return (
                  <li
                    key={entry.id}
                    className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 hover:bg-[#F8F8F6] dark:hover:bg-[#1A202A] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#141517] dark:text-[#F1F3F5] truncate">
                        {entry.documentTitle}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C616B] dark:text-[#98A1B0]">
                        <span className="truncate max-w-[220px] sm:max-w-[260px]">
                          {entry.chapterTitle}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          p. {entry.pageNumber} ({entry.progressPercent}%)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDurationVerbose(entry.durationListenedSeconds)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(entry.timestamp)}</span>
                      </div>
                    </div>

                    {targetDoc && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveScreen("reader");
                          playFromSegment(entry.segmentIndex, 0, targetDoc);
                        }}
                        className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 sm:px-2.5 min-h-[38px] sm:min-h-0 py-1.5 sm:py-1 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] bg-[#0F766E]/10 sm:bg-transparent dark:bg-[#2DD4BF]/15 sm:dark:bg-transparent hover:bg-[#0F766E]/10 dark:hover:bg-[#2DD4BF]/15 rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Jump Here</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}

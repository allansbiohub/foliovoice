import React, { useMemo, useState } from "react";
import { Bookmark, Play, Search, Trash2 } from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { BookmarkItem, BookmarkSource } from "../types";

type BookmarkCategory = "all" | "contents" | "user";

const SOURCE_LABELS: Record<BookmarkSource, string> = {
  "pdf-outline": "PDF Outline",
  "toc-page": "Contents Page",
  heading: "Detected Heading",
  user: "Saved Bookmark",
};

export function BookmarksScreen() {
  const { documents, jumpToBookmark, deleteBookmark } = useAudioPlayer();

  const [selectedDocId, setSelectedDocId] = useState<string>("all");
  const [category, setCategory] = useState<BookmarkCategory>("all");
  const [query, setQuery] = useState("");

  const flatBookmarks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      docId: string;
      docTitle: string;
      bookmark: BookmarkItem;
    }> = [];

    for (const doc of documents) {
      if (selectedDocId !== "all" && doc.id !== selectedDocId) continue;
      for (const bm of doc.bookmarks) {
        if (category === "contents" && bm.source === "user") continue;
        if (category === "user" && bm.source !== "user") continue;
        if (
          q &&
          !bm.title.toLowerCase().includes(q) &&
          !doc.title.toLowerCase().includes(q) &&
          !(bm.note?.toLowerCase().includes(q) ?? false)
        ) {
          continue;
        }
        list.push({ docId: doc.id, docTitle: doc.title, bookmark: bm });
      }
    }

    return list;
  }, [documents, selectedDocId, category, query]);

  const totalContents = useMemo(
    () =>
      documents.reduce(
        (sum, d) => sum + d.bookmarks.filter((b) => b.source !== "user").length,
        0
      ),
    [documents]
  );

  const totalSaved = useMemo(
    () =>
      documents.reduce(
        (sum, d) => sum + d.bookmarks.filter((b) => b.source === "user").length,
        0
      ),
    [documents]
  );

  return (
    <main className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-44 md:pb-32 space-y-6 sm:space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 sm:pb-6 border-b border-[#E6E6E2] dark:border-[#232A35]">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#141517] dark:text-[#F1F3F5]">
            Contents & Navigation Bookmarks
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-[#5C616B] dark:text-[#98A1B0] font-mono tabular-nums">
            <span>{totalContents} contents</span>
            <span aria-hidden="true">·</span>
            <span>{totalSaved} personal</span>
            <span aria-hidden="true">·</span>
            <span>{documents.length} docs</span>
          </div>
        </div>

        {/* Category segmented buttons */}
        <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#EFEFEB] dark:bg-[#1B212B] rounded-lg w-full sm:w-auto">
          {(
            [
              { id: "all", label: "All Marks" },
              { id: "contents", label: "Contents" },
              { id: "user", label: "Personal" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === tab.id
                  ? "bg-white dark:bg-[#27303F] text-[#141517] dark:text-[#F1F3F5] shadow-xs"
                  : "text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Filter Bar (16px text on mobile to prevent iOS Safari focus zoom) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8A909B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapter titles, bookmarks, or notes…"
            aria-label="Search bookmarks"
            className="w-full pl-9 pr-3 py-2.5 sm:py-2 text-base sm:text-sm bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-lg text-[#141517] dark:text-[#F1F3F5] placeholder:text-[#8A909B] focus:outline-none focus:border-[#0F766E]"
          />
        </div>

        <select
          value={selectedDocId}
          onChange={(e) => setSelectedDocId(e.target.value)}
          aria-label="Filter by document"
          className="px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-lg text-[#141517] dark:text-[#F1F3F5] focus:outline-none focus:border-[#0F766E] sm:w-64"
        >
          <option value="all">All Documents</option>
          {documents.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.title}
            </option>
          ))}
        </select>
      </div>

      {/* Bookmarks List / Table */}
      <section className="bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-xl overflow-hidden">
        {flatBookmarks.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <Bookmark className="w-6 h-6 mx-auto text-[#8A909B] mb-2.5" />
            <p className="text-sm text-[#5C616B] dark:text-[#98A1B0]">
              No bookmarks match the current filter.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile iPhone Stacked Touch List (< sm) */}
            <ul className="sm:hidden divide-y divide-[#EFEFEB] dark:divide-[#202631]">
              {flatBookmarks.map(({ docId, docTitle, bookmark }) => (
                <li
                  key={`${docId}-${bookmark.id}`}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => jumpToBookmark(docId, bookmark, true)}
                    className="flex-1 min-w-0 text-left active:opacity-75 cursor-pointer"
                  >
                    <div className="text-sm font-medium text-[#141517] dark:text-[#F1F3F5] leading-snug">
                      {bookmark.title}
                    </div>
                    {bookmark.note && (
                      <div className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5 line-clamp-2">
                        {bookmark.note}
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#6E747F] dark:text-[#8E98A8]">
                      <span className="truncate max-w-[180px]">{docTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        p. {bookmark.pageNumber}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => jumpToBookmark(docId, bookmark, true)}
                      aria-label={`Jump to ${bookmark.title}`}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 rounded-lg"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Jump</span>
                    </button>
                    {bookmark.source === "user" && (
                      <button
                        type="button"
                        onClick={() => deleteBookmark(docId, bookmark.id)}
                        aria-label={`Delete bookmark ${bookmark.title}`}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[#8A909B] hover:text-[#DC2626] dark:hover:text-[#F87171] rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop / Tablet Data Table (sm+) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E6E6E2] dark:border-[#232A35] text-xs font-medium text-[#6E747F] dark:text-[#8E98A8]">
                    <th className="py-3 px-4">Section / Bookmark</th>
                    <th className="py-3 px-4 hidden md:table-cell">Document</th>
                    <th className="py-3 px-4">Origin</th>
                    <th className="py-3 px-4 text-right">Page</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEB] dark:divide-[#202631] text-sm">
                  {flatBookmarks.map(({ docId, docTitle, bookmark }) => (
                    <tr
                      key={`${docId}-${bookmark.id}`}
                      className="hover:bg-[#F8F8F6] dark:hover:bg-[#1A202A] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div
                          style={{
                            paddingLeft:
                              selectedDocId !== "all"
                                ? `${bookmark.level * 14}px`
                                : undefined,
                          }}
                        >
                          <div className="font-medium text-[#141517] dark:text-[#F1F3F5]">
                            {bookmark.title}
                          </div>
                          {bookmark.note && (
                            <div className="text-xs text-[#5C616B] dark:text-[#98A1B0] mt-0.5">
                              {bookmark.note}
                            </div>
                          )}
                          <div className="md:hidden text-xs text-[#6E747F] dark:text-[#8E98A8] mt-0.5">
                            {docTitle}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5C616B] dark:text-[#98A1B0] hidden md:table-cell max-w-[220px] truncate">
                        {docTitle}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6E747F] dark:text-[#8E98A8] whitespace-nowrap">
                        {SOURCE_LABELS[bookmark.source]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#5C616B] dark:text-[#98A1B0] whitespace-nowrap">
                        p. {bookmark.pageNumber}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => jumpToBookmark(docId, bookmark, true)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:bg-[#0F766E]/10 dark:hover:bg-[#2DD4BF]/15 rounded-md transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Jump</span>
                          </button>
                          {bookmark.source === "user" && (
                            <button
                              type="button"
                              onClick={() => deleteBookmark(docId, bookmark.id)}
                              aria-label={`Delete bookmark ${bookmark.title}`}
                              className="p-1.5 text-[#8A909B] hover:text-[#DC2626] dark:hover:text-[#F87171] rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

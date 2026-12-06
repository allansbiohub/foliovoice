import React, { useEffect, useRef, useState } from "react";
import { Download, FileAudio, FileText, FileType, Loader2, X } from "lucide-react";
import { useAudioPlayer } from "../context/AudioPlayerContext";
import { PdfDocumentRecord } from "../types";

interface DownloadMenuProps {
  document: PdfDocumentRecord;
  variant?: "button" | "icon";
  align?: "left" | "right";
  direction?: "down" | "up";
  showChapterAudio?: boolean;
  hideLabelOnMobile?: boolean;
}

export function DownloadMenu({
  document: doc,
  variant = "button",
  align = "right",
  direction = "down",
  showChapterAudio = false,
  hideLabelOnMobile = false,
}: DownloadMenuProps) {
  const {
    audioExport,
    downloadDocumentPdf,
    downloadDocumentTranscript,
    exportDocumentAudio,
  } = useAudioPlayer();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const isExportingThisDoc = audioExport?.documentId === doc.id;
  const hasChapters = doc.bookmarks.some((b) => b.source !== "user");

  const renderMenuItems = (mobile: boolean) => (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          downloadDocumentPdf(doc);
        }}
        className={`w-full flex items-start gap-3 text-left hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] active:bg-[#EAEAE5] dark:active:bg-[#2B3342] transition-colors cursor-pointer ${
          mobile ? "px-4 py-3.5 rounded-xl min-h-[54px]" : "px-2.5 py-2 rounded-lg"
        }`}
      >
        <FileText
          className={`${
            mobile ? "w-5 h-5" : "w-4 h-4"
          } text-[#0F766E] dark:text-[#2DD4BF] mt-0.5 shrink-0`}
        />
        <div>
          <div
            className={`${
              mobile ? "text-sm" : "text-xs"
            } font-medium text-[#141517] dark:text-[#F1F3F5]`}
          >
            Document PDF (.pdf)
          </div>
          <div
            className={`${
              mobile ? "text-xs" : "text-[11px]"
            } text-[#6E747F] dark:text-[#8E98A8]`}
          >
            {doc.hasRawPdf ? "Original uploaded file" : "Formatted archival PDF"}
          </div>
        </div>
      </button>

      <button
        type="button"
        disabled={Boolean(audioExport)}
        onClick={() => {
          setOpen(false);
          exportDocumentAudio(doc, "full");
        }}
        className={`w-full flex items-start gap-3 text-left hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] active:bg-[#EAEAE5] dark:active:bg-[#2B3342] disabled:opacity-50 transition-colors cursor-pointer ${
          mobile ? "px-4 py-3.5 rounded-xl min-h-[54px]" : "px-2.5 py-2 rounded-lg"
        }`}
      >
        <FileAudio
          className={`${
            mobile ? "w-5 h-5" : "w-4 h-4"
          } text-[#0F766E] dark:text-[#2DD4BF] mt-0.5 shrink-0`}
        />
        <div>
          <div
            className={`${
              mobile ? "text-sm" : "text-xs"
            } font-medium text-[#141517] dark:text-[#F1F3F5]`}
          >
            Full Audiobook (.wav)
          </div>
          <div
            className={`${
              mobile ? "text-xs" : "text-[11px]"
            } text-[#6E747F] dark:text-[#8E98A8]`}
          >
            All {doc.segments.length} segments in natural voice
          </div>
        </div>
      </button>

      {showChapterAudio && hasChapters && (
        <button
          type="button"
          disabled={Boolean(audioExport)}
          onClick={() => {
            setOpen(false);
            exportDocumentAudio(doc, "chapter");
          }}
          className={`w-full flex items-start gap-3 text-left hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] active:bg-[#EAEAE5] dark:active:bg-[#2B3342] disabled:opacity-50 transition-colors cursor-pointer ${
            mobile ? "px-4 py-3.5 rounded-xl min-h-[54px]" : "px-2.5 py-2 rounded-lg"
          }`}
        >
          <FileAudio
            className={`${
              mobile ? "w-5 h-5" : "w-4 h-4"
            } text-[#5C616B] dark:text-[#98A1B0] mt-0.5 shrink-0`}
          />
          <div>
            <div
              className={`${
                mobile ? "text-sm" : "text-xs"
              } font-medium text-[#141517] dark:text-[#F1F3F5]`}
            >
              Current Chapter (.wav)
            </div>
            <div
              className={`${
                mobile ? "text-xs" : "text-[11px]"
              } text-[#6E747F] dark:text-[#8E98A8]`}
            >
              Active section audio only
            </div>
          </div>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setOpen(false);
          downloadDocumentTranscript(doc);
        }}
        className={`w-full flex items-start gap-3 text-left hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] active:bg-[#EAEAE5] dark:active:bg-[#2B3342] transition-colors cursor-pointer ${
          mobile ? "px-4 py-3.5 rounded-xl min-h-[54px]" : "px-2.5 py-2 rounded-lg"
        }`}
      >
        <FileType
          className={`${
            mobile ? "w-5 h-5" : "w-4 h-4"
          } text-[#5C616B] dark:text-[#98A1B0] mt-0.5 shrink-0`}
        />
        <div>
          <div
            className={`${
              mobile ? "text-sm" : "text-xs"
            } font-medium text-[#141517] dark:text-[#F1F3F5]`}
          >
            Clean Transcript (.txt)
          </div>
          <div
            className={`${
              mobile ? "text-xs" : "text-[11px]"
            } text-[#6E747F] dark:text-[#8E98A8]`}
          >
            Extracted text with contents & pages
          </div>
        </div>
      </button>
    </>
  );

  return (
    <div ref={containerRef} className="relative inline-block">
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`Download ${doc.title}`}
          title="Download PDF, audio, or transcript"
          className={`min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
            open || isExportingThisDoc
              ? "text-[#0F766E] dark:text-[#2DD4BF] bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15"
              : "text-[#5C616B] dark:text-[#98A1B0] hover:text-[#141517] dark:hover:text-[#F1F3F5] hover:bg-[#F1F1EE] dark:hover:bg-[#232A35]"
          }`}
        >
          {isExportingThisDoc ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`Download ${doc.title}`}
          className={`inline-flex items-center justify-center gap-1.5 ${
            hideLabelOnMobile
              ? "min-w-[38px] min-h-[38px] px-2 sm:min-w-0 sm:min-h-0 sm:px-3 sm:py-1.5"
              : "min-h-[42px] sm:min-h-0 px-3.5 sm:px-3 py-2 sm:py-1.5"
          } text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
            open || isExportingThisDoc
              ? "bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]"
              : "text-[#141517] dark:text-[#E2E6EC] bg-[#F4F4F1] dark:bg-[#222934] hover:bg-[#EAEAE5] dark:hover:bg-[#2B3342]"
          }`}
        >
          {isExportingThisDoc ? (
            <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin" />
          ) : (
            <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          )}
          <span className={hideLabelOnMobile ? "hidden sm:inline" : ""}>
            {isExportingThisDoc ? "Exporting…" : "Download"}
          </span>
        </button>
      )}

      {open && (
        <>
          {/* Desktop / Tablet Anchored Popover */}
          <div
            className={`hidden sm:block absolute z-50 w-64 p-1.5 rounded-xl bg-white dark:bg-[#1A2029] border border-[#E6E6E2] dark:border-[#2C3442] shadow-lg ${
              align === "right" ? "right-0" : "left-0"
            } ${direction === "up" ? "bottom-full mb-2" : "top-full mt-2"}`}
          >
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#6E747F] dark:text-[#8E98A8] border-b border-[#EFEFEB] dark:border-[#252D3A] mb-1 truncate">
              Download · {doc.title}
            </div>
            {renderMenuItems(false)}
          </div>

          {/* Mobile iPhone Native Bottom Sheet */}
          <div className="sm:hidden fixed inset-0 z-[60] flex flex-col justify-end">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
            />
            <div className="relative z-10 bg-white dark:bg-[#151A21] rounded-t-3xl border-t border-[#E6E6E2] dark:border-[#262D38] shadow-2xl pb-safe">
              <div className="flex justify-center pt-2.5 pb-1">
                <span className="w-10 h-1 rounded-full bg-[#D8D8D2] dark:bg-[#323B49]" />
              </div>
              <div className="px-5 py-2.5 border-b border-[#EFEFEB] dark:border-[#232A35] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#6E747F] dark:text-[#8E98A8]">
                    Download
                  </div>
                  <div className="text-sm font-semibold text-[#141517] dark:text-[#F1F3F5] truncate">
                    {doc.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close download menu"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-full text-[#5C616B] dark:text-[#98A1B0]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-2 space-y-1">{renderMenuItems(true)}</div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

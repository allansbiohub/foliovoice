import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { pdfjsLib } from "../lib/pdfParser";
import { getPdfBinary } from "../lib/storage";
import { PdfDocumentRecord } from "../types";

interface PdfPageCanvasProps {
  document: PdfDocumentRecord;
  pageNumber: number;
  onPageChange: (page: number) => void;
  activeSegmentIndex: number;
  onSelectSegment: (segmentIndex: number) => void;
}

export function PdfPageCanvas({
  document: doc,
  pageNumber,
  onPageChange,
  activeSegmentIndex,
  onSelectSegment,
}: PdfPageCanvasProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [zoom, setZoom] = useState<number>(() =>
    typeof window !== "undefined" && window.innerWidth < 640 ? 1.0 : 1.15
  );
  const [userAdjustedZoom, setUserAdjustedZoom] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [renderingPage, setRenderingPage] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [loadedDocId, setLoadedDocId] = useState<string | null>(null);

  // Track viewport container width so PDFs auto-fit cleanly on iPhone screens
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      setContainerWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  // Reset manual zoom override when switching documents
  useEffect(() => {
    setUserAdjustedZoom(false);
  }, [doc.id]);

  // Load binary PDF proxy whenever document changes
  useEffect(() => {
    let cancelled = false;
    setPdfError(null);

    if (!doc.hasRawPdf) {
      if (loadingTaskRef.current) {
        loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
      setLoadedDocId(null);
      return;
    }

    async function loadBinary() {
      setLoadingPdf(true);
      try {
        const buffer = await getPdfBinary(doc.id);
        if (!buffer) {
          if (!cancelled) setPdfError("Original PDF binary is not cached locally.");
          return;
        }
        const copy = buffer.slice(0);
        const task = pdfjsLib.getDocument({ data: new Uint8Array(copy) });
        const proxy = await task.promise;
        if (cancelled) {
          task.destroy().catch(() => {});
          return;
        }
        if (loadingTaskRef.current) {
          loadingTaskRef.current.destroy().catch(() => {});
        }
        loadingTaskRef.current = task;
        pdfDocRef.current = proxy;
        setLoadedDocId(doc.id);
      } catch {
        if (!cancelled) setPdfError("Unable to render PDF canvas for this file.");
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    }

    loadBinary();
    return () => {
      cancelled = true;
    };
  }, [doc.id, doc.hasRawPdf]);

  // Render requested page onto HiDPI canvas (auto-fitting width on iPhone)
  useEffect(() => {
    const proxy = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!proxy || !canvas || loadedDocId !== doc.id) return;

    let cancelled = false;

    async function render() {
      setRenderingPage(true);
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }
        const safePage = Math.max(1, Math.min(proxy!.numPages, pageNumber));
        const page = await proxy!.getPage(safePage);
        if (cancelled) return;

        // Compute responsive scale: auto-fit on narrow screens unless user manually zoomed
        let effectiveScale = zoom;
        if (!userAdjustedZoom && containerWidth > 0 && containerWidth < 720) {
          const baseViewport = page.getViewport({ scale: 1 });
          const targetWidth = Math.max(240, containerWidth - 20);
          effectiveScale = Math.min(1.25, Math.max(0.45, targetWidth / baseViewport.width));
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: effectiveScale });
        const outputViewport = page.getViewport({ scale: effectiveScale * dpr });

        canvas!.width = Math.floor(outputViewport.width);
        canvas!.height = Math.floor(outputViewport.height);
        canvas!.style.width = `${Math.floor(viewport.width)}px`;
        canvas!.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas!.getContext("2d");
        if (!ctx) return;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas!.width, canvas!.height);

        const task = page.render({
          canvasContext: ctx,
          viewport: outputViewport,
          canvas: canvas!,
        });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: unknown) {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          (err as { name: string }).name === "RenderingCancelledException"
        ) {
          return;
        }
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    }

    render();
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [doc.id, loadedDocId, pageNumber, zoom, userAdjustedZoom, containerWidth]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (loadingTaskRef.current) {
        loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
    };
  }, []);

  const pageSegments = doc.segments.filter((s) => s.pageNumber === pageNumber);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Page & Zoom toolbar */}
      <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-4 py-1.5 sm:py-2.5 border-b border-[#E6E6E2] dark:border-[#232A35] bg-white dark:bg-[#151A21]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => onPageChange(pageNumber - 1)}
            aria-label="Previous page"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 inline-flex items-center justify-center rounded-md text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono tabular-nums text-[#141517] dark:text-[#F1F3F5] px-1 whitespace-nowrap">
            Page {pageNumber} / {doc.pageCount}
          </span>
          <button
            type="button"
            disabled={pageNumber >= doc.pageCount}
            onClick={() => onPageChange(pageNumber + 1)}
            aria-label="Next page"
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 inline-flex items-center justify-center rounded-md text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {doc.hasRawPdf && (
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={() => {
                setUserAdjustedZoom(true);
                setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)));
              }}
              aria-label="Zoom out"
              className="min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 inline-flex items-center justify-center rounded-md text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setUserAdjustedZoom(false)}
              title="Fit page to screen width"
              className="text-xs font-mono tabular-nums text-[#5C616B] dark:text-[#98A1B0] min-w-[42px] text-center py-1 rounded hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] cursor-pointer"
            >
              {userAdjustedZoom ? `${Math.round(zoom * 100)}%` : "Fit"}
            </button>
            <button
              type="button"
              onClick={() => {
                setUserAdjustedZoom(true);
                setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)));
              }}
              aria-label="Zoom in"
              className="min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 inline-flex items-center justify-center rounded-md text-[#5C616B] dark:text-[#98A1B0] hover:bg-[#F4F4F1] dark:hover:bg-[#232A35] cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Rendered PDF Page or Formatted Archival Sheet for Starter Samples */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto p-2.5 sm:p-6 pb-44 md:pb-28 flex justify-center items-start bg-[#F1F1EE] dark:bg-[#0B0E12]"
      >
        {doc.hasRawPdf ? (
          <div className="relative">
            {(loadingPdf || renderingPage) && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 dark:bg-[#151A21]/70 rounded-sm">
                <Loader2 className="w-5 h-5 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" />
              </div>
            )}
            {pdfError ? (
              <div className="p-6 sm:p-8 text-sm text-[#5C616B] dark:text-[#98A1B0] bg-white dark:bg-[#151A21] border border-[#E6E6E2] dark:border-[#262D38] rounded-lg max-w-md text-center">
                {pdfError}
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                className="shadow-sm border border-[#E2E2DD] dark:border-[#262D38] bg-white rounded-[2px] block"
              />
            )}
          </div>
        ) : (
          <article className="w-full max-w-[660px] min-h-0 sm:min-h-[760px] bg-white dark:bg-[#161B23] border border-[#E2E2DD] dark:border-[#262D38] shadow-sm px-5 py-7 sm:px-14 sm:py-12 flex flex-col justify-between rounded-sm sm:rounded-none">
            <div>
              <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-[#7C828D] pb-4 sm:pb-6 mb-6 sm:mb-8 border-b border-[#EFEFEB] dark:border-[#232A35]">
                <span className="truncate">{doc.title}</span>
                <span className="tabular-nums shrink-0">{doc.author}</span>
              </div>
              <div className="space-y-4 sm:space-y-5 font-serif">
                {pageSegments.map((seg) => {
                  const isActive = seg.index === activeSegmentIndex;
                  return (
                    <div
                      key={seg.index}
                      onClick={() => onSelectSegment(seg.index)}
                      className={`cursor-pointer rounded-md px-2.5 py-2 sm:py-1.5 -mx-2.5 transition-colors ${
                        isActive
                          ? "bg-[#0F766E]/10 dark:bg-[#2DD4BF]/12 text-[#141517] dark:text-[#F8FAFC]"
                          : "hover:bg-[#F5F5F2] dark:hover:bg-[#1D2430] active:bg-[#EFEFEB] dark:active:bg-[#232B38]"
                      }`}
                    >
                      {seg.isHeading ? (
                        <h3 className="text-lg sm:text-xl font-semibold text-[#141517] dark:text-[#F1F3F5] leading-snug">
                          {seg.text}
                        </h3>
                      ) : (
                        <p className="text-[16px] leading-[1.75] sm:leading-[1.8] text-[#27292E] dark:text-[#D5DAE2]">
                          {seg.text}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="pt-8 sm:pt-10 mt-6 sm:mt-8 border-t border-[#EFEFEB] dark:border-[#232A35] text-center font-mono text-xs tabular-nums text-[#7C828D]">
              {pageNumber}
            </div>
          </article>
        )}
      </div>
    </div>
  );
}

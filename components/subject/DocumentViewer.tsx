"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type * as PdfJs from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  LoaderCircle,
  Maximize,
  Minimize,
  Minus,
  Plus,
  X,
} from "lucide-react";
import type { Resource } from "@/lib/library";
import { KIND_LABELS } from "@/lib/library";

interface DocumentViewerProps {
  resource: Resource;
  onClose: () => void;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.15;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Full-screen document viewer. PDFs render through pdf.js (self-hosted worker)
 * with page navigation, zoom, full-screen, download and Drive links. If pdf.js
 * cannot render a file, the viewer falls back to Google Drive's own preview.
 */
export default function DocumentViewer({ resource, onClose }: DocumentViewerProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<PdfJs.PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<PdfJs.PDFDocumentLoadingTask | null>(null);

  const [docLoaded, setDocLoaded] = useState(false);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [pageText, setPageText] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isPdf = resource.isPdf && !loadError;

  /* ------------------------------ lifecycle ----------------------------- */

  // Lock page scroll behind the viewer and close on Escape.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  /* ------------------------------ PDF load ------------------------------ */

  useEffect(() => {
    if (!resource.isPdf) return;
    let cancelled = false;

    setDocLoaded(false);
    setLoadError(null);
    setRenderError(null);
    setNumPages(0);
    setPage(1);
    setPageText("1");
    setZoom(1);

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        if (cancelled) return;

        // Google's download hosts reject CORS fetches, so pdf.js reads the file
        // through our same-origin streaming proxy (which supports Range).
        const task = pdfjs.getDocument({
          url: `/api/files/${encodeURIComponent(resource.id)}`,
          withCredentials: false,
        });
        loadingTaskRef.current = task;
        const doc = await task.promise;
        if (cancelled) {
          void doc.cleanup().catch(() => undefined);
          return;
        }
        docRef.current = doc;
        setNumPages(doc.numPages);
        setPage(1);
        setDocLoaded(true);
      } catch (error) {
        if (cancelled) return;
        const name = (error as Error)?.name;
        if (name === "AbortException") return;
        console.error("[viewer] PDF load failed:", error);
        setLoadError(
          "This PDF could not be opened directly. The Google Drive preview is shown below instead.",
        );
      }
    })();

    return () => {
      cancelled = true;
      try {
        void loadingTaskRef.current?.destroy();
      } catch {
        /* already destroyed */
      }
      loadingTaskRef.current = null;
      docRef.current = null;
    };
  }, [resource.id, resource.isPdf]);

  /* ------------------------ measure the viewport ------------------------ */

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const measure = () => setContainerWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [isPdf]);

  /* ------------------------------ rendering ----------------------------- */

  useEffect(() => {
    if (!isPdf || !docLoaded) return;
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas) return;

    let cancelled = false;
    let task: PdfJs.RenderTask | null = null;
    setRendering(true);
    setRenderError(null);

    (async () => {
      try {
        const pdfPage = await doc.getPage(page);
        if (cancelled) return;

        const unscaled = pdfPage.getViewport({ scale: 1 });
        const padding = containerWidth < 700 ? 12 : 32;
        const available = Math.max((containerWidth || window.innerWidth) - padding * 2, 240);
        const fitScale = available / unscaled.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: fitScale * zoom * dpr });

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        task = pdfPage.render({ canvas, viewport });
        await task.promise;
        if (!cancelled) setRendering(false);
      } catch (error) {
        if (cancelled) return;
        const name = (error as Error)?.name;
        if (name === "RenderingCancelledException" || name === "AbortException") return;
        console.error("[viewer] PDF render failed:", error);
        setRenderError("This page could not be drawn. Use the Google Drive preview below.");
        setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      if (task) {
        try {
          task.cancel();
        } catch {
          /* already finished */
        }
      }
    };
  }, [isPdf, docLoaded, page, zoom, containerWidth]);

  /* ------------------------------ controls ------------------------------ */

  const goToPage = useCallback(
    (next: number) => {
      setPage((current) => {
        const target = clamp(next, 1, Math.max(1, numPages || 1));
        return target === current ? current : target;
      });
    },
    [numPages],
  );

  useEffect(() => {
    setPageText(String(page));
  }, [page]);

  const commitPageText = useCallback(() => {
    const parsed = Number.parseInt(pageText, 10);
    if (Number.isFinite(parsed)) goToPage(parsed);
    setPageText(String(Number.isFinite(parsed) ? clamp(parsed, 1, Math.max(1, numPages || 1)) : page));
  }, [pageText, goToPage, page, numPages]);

  const zoomBy = useCallback((delta: number) => {
    setZoom((current) => clamp(Math.round((current + delta) * 100) / 100, ZOOM_MIN, ZOOM_MAX));
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const node = overlayRef.current;
    if (!node) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (node.requestFullscreen) {
        await node.requestFullscreen();
      }
    } catch {
      /* Full-screen is not available on this browser; the viewer is already full-viewport. */
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (document.fullscreenElement) return; // let the browser exit full-screen first
        event.preventDefault();
        onClose();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (!isPdf || !docLoaded) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToPage(page - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goToPage(page + 1);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(ZOOM_STEP);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomBy(-ZOOM_STEP);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, isPdf, docLoaded, goToPage, page, zoomBy]);

  const meta = `${resource.subjectSlug ? `${KIND_LABELS[resource.kind]} · ` : ""}${resource.extension ? resource.extension.toUpperCase() : resource.mimeType}`;
  const showIframe = !resource.isPdf || Boolean(loadError) || Boolean(renderError);
  const iframeMessage = loadError ?? renderError;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Document viewer: ${resource.title}`}
      className="fixed inset-0 z-[80] flex flex-col bg-black/95 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-hair px-3 py-2.5 md:gap-3 md:px-6 md:py-3">
        <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hair bg-white/[0.03] text-dim sm:flex">
          <FileText size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-medium text-ink md:text-[14.5px]">{resource.title}</p>
          <p className="mt-0.5 truncate text-[11px] text-faint">
            {resource.name} · {meta}
          </p>
        </div>

        <a
          href={resource.openUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-btn shrink-0"
          aria-label="Open the original document in Google Drive"
          title="Open in Google Drive"
        >
          <ExternalLink size={15} />
          <span className="hidden lg:inline">Drive</span>
        </a>
        <a
          href={resource.downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-btn shrink-0"
          aria-label={`Download ${resource.name}`}
          title="Download"
        >
          <Download size={15} />
          <span className="hidden lg:inline">Download</span>
        </a>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn shrink-0"
          aria-label="Close document viewer"
          title="Close (Esc)"
        >
          <X size={18} />
        </button>
      </div>

      {/* Toolbar */}
      {isPdf && docLoaded ? (
        <div className="flex items-center justify-between gap-2 border-b border-hair px-3 py-2 md:px-6">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1}
              className="icon-btn"
              aria-label="Previous page"
              title="Previous page (←)"
            >
              <ChevronLeft size={18} />
            </button>
            <label className="flex items-center gap-1.5 text-[12px] text-dim">
              <span className="sr-only">Page number</span>
              <input
                value={pageText}
                onChange={(event) => setPageText(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                onBlur={commitPageText}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitPageText();
                    (event.target as HTMLInputElement).blur();
                  }
                }}
                inputMode="numeric"
                aria-label={`Page number, of ${numPages}`}
                className="h-8 w-11 rounded-lg border border-hair bg-white/[0.04] text-center text-[12px] text-ink outline-none transition-colors focus:border-white/30"
              />
              <span className="tabular-nums text-faint">/ {numPages}</span>
            </label>
            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={page >= numPages}
              className="icon-btn"
              aria-label="Next page"
              title="Next page (→)"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="flex items-center gap-0.5 md:gap-1">
            <button
              type="button"
              onClick={() => zoomBy(-ZOOM_STEP)}
              disabled={zoom <= ZOOM_MIN}
              className="icon-btn"
              aria-label="Zoom out"
              title="Zoom out (−)"
            >
              <Minus size={15} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="icon-btn min-w-[54px] text-[12px] tabular-nums"
              aria-label="Reset zoom to fit width"
              title="Fit to width"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomBy(ZOOM_STEP)}
              disabled={zoom >= ZOOM_MAX}
              className="icon-btn"
              aria-label="Zoom in"
              title="Zoom in (+)"
            >
              <Plus size={15} />
            </button>
            <span className="mx-1 hidden h-5 w-px bg-hair sm:block" />
            <button
              type="button"
              onClick={toggleFullscreen}
              className="icon-btn"
              aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
              title={isFullscreen ? "Exit full screen" : "Full screen"}
            >
              {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
            </button>
          </div>
        </div>
      ) : null}

      {/* Body */}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto overscroll-contain bg-[#050608]">
        {showIframe ? (
          <div className="flex h-full min-h-[70vh] flex-col">
            {iframeMessage ? (
              <p className="shrink-0 border-b border-hair px-5 py-2.5 text-center text-[12px] text-dim">
                {iframeMessage}
              </p>
            ) : null}
            <iframe
              src={resource.previewUrl}
              title={`Google Drive preview: ${resource.name}`}
              className="min-h-[70vh] w-full flex-1 border-0 bg-black"
              allow="autoplay"
              allowFullScreen
            />
          </div>
        ) : (
          <>
            {(!docLoaded || rendering) && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-center pt-10">
                <span className="glass-soft inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-[12px] text-dim">
                  <LoaderCircle size={14} className="animate-spin" />
                  {docLoaded ? "Drawing page…" : "Opening document…"}
                </span>
              </div>
            )}
            <div className="flex min-h-full w-max min-w-full items-start justify-center p-3 md:p-8">
              <div className="relative shadow-[0_30px_90px_rgba(0,0,0,0.6)]">
                <canvas
                  ref={canvasRef}
                  className="block max-w-none bg-white"
                  role="img"
                  aria-label={`${resource.name}, page ${page} of ${numPages || "?"}`}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* Footer hint (desktop) */}
      <div className="hidden items-center justify-between border-t border-hair px-6 py-2 text-[11px] text-faint md:flex">
        <span>PDF · {resource.name}</span>
        <span>← → pages · + − zoom · Esc close</span>
      </div>
    </div>
  );
}

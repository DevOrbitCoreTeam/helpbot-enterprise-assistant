import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileImage,
  FileText,
  Maximize2,
  Minimize2,
  Scan,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { triggerBlobDownload } from "../graphql/client";
import { parseDocxArrayBuffer, type DocxBlock, type DocxRun } from "../utils/docxPreview";
import { isRenderCancelledError, loadPdfDocument } from "../utils/pdfLoader";

export interface AttachmentPreviewTarget {
  title: string;
  fileName: string;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  loadBuffer: () => Promise<{
    buffer: ArrayBuffer;
    mimeType?: string | null;
    fileName?: string | null;
  }>;
  onDownload?: () => Promise<void> | void;
}

interface AttachmentPreviewModalProps {
  target: AttachmentPreviewTarget | null;
  onClose: () => void;
}

type DetectedPreviewKind = "pdf" | "image" | "docx" | "txt" | "doc" | "unsupported";

function getFileExtension(fileName: string): string {
  const base = (fileName || "").trim().toLowerCase();
  const idx = base.lastIndexOf(".");
  return idx >= 0 ? base.slice(idx) : "";
}

function detectPreviewKind(fileName: string, mimeType?: string | null): DetectedPreviewKind {
  const ext = getFileExtension(fileName);
  const mime = (mimeType || "").toLowerCase().split(";")[0].trim();

  if (ext === ".pdf" || mime === "application/pdf") return "pdf";
  if (
    ext === ".png" ||
    ext === ".jpg" ||
    ext === ".jpeg" ||
    ext === ".webp" ||
    mime === "image/png" ||
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/webp"
  ) {
    return "image";
  }
  if (
    ext === ".docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (ext === ".txt" || mime === "text/plain") return "txt";
  if (ext === ".doc" || mime === "application/msword") return "doc";
  return "unsupported";
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function kindBadgeLabel(kind: DetectedPreviewKind, ext: string): string {
  switch (kind) {
    case "pdf":
      return "PDF";
    case "image":
      return ext ? ext.replace(".", "").toUpperCase() : "IMAGE";
    case "docx":
      return "DOCX";
    case "doc":
      return "DOC";
    case "txt":
      return "TXT";
    default:
      return ext ? ext.replace(".", "").toUpperCase() : "FILE";
  }
}

function renderDocxRuns(runs: DocxRun[]) {
  return runs.map((run, idx) => {
    let content: React.ReactNode = run.text;
    if (run.bold) content = <strong>{content}</strong>;
    if (run.italic) content = <em>{content}</em>;
    if (run.underline) content = <span className="att-docx-underline">{content}</span>;
    return <React.Fragment key={idx}>{content}</React.Fragment>;
  });
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  target,
  onClose,
}) => {
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderTaskRef = useRef<any>(null);
  const loadedBufferRef = useRef<ArrayBuffer | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [resolvedFileName, setResolvedFileName] = useState("");
  const [resolvedMimeType, setResolvedMimeType] = useState("");
  const [resolvedSizeBytes, setResolvedSizeBytes] = useState<number | null>(null);

  // PDF state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [totalPages, setTotalPages] = useState(1);
  const [pdfScale, setPdfScale] = useState(1.15);
  const [fitToWidth, setFitToWidth] = useState(true);

  // Image state
  const [imageBlobUrl, setImageBlobUrl] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);
  const [imageFitScreen, setImageFitScreen] = useState(true);

  // Document (DOCX / TXT) state
  const [docxBlocks, setDocxBlocks] = useState<DocxBlock[] | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [docZoom, setDocZoom] = useState(1);

  const effectiveFileName = resolvedFileName || target?.fileName || "attachment";
  const effectiveMimeType = resolvedMimeType || target?.mimeType || "";
  const previewKind = useMemo(
    () => detectPreviewKind(effectiveFileName, effectiveMimeType),
    [effectiveFileName, effectiveMimeType]
  );

  // Render active PDF page onto canvas (cancels any in-flight render to avoid PDF.js canvas race)
  const renderPdfPage = useCallback(
    async (pageNum: number, desiredScale: number, useFitWidth: boolean) => {
      const pdfDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (!pdfDoc || !canvas) return;

      if (renderTaskRef.current && typeof renderTaskRef.current.cancel === "function") {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore cancellation errors
        }
        renderTaskRef.current = null;
      }

      try {
        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        let effectiveScale = desiredScale;

        if (useFitWidth && stageRef.current && baseViewport.width > 0) {
          const availableWidth = Math.max(260, stageRef.current.clientWidth - 48);
          effectiveScale = Number(
            Math.min(2.5, Math.max(0.5, availableWidth / baseViewport.width)).toFixed(2)
          );
          if (Math.abs(effectiveScale - desiredScale) > 0.02) {
            setPdfScale(effectiveScale);
          }
        }

        const viewport = page.getViewport({ scale: effectiveScale });
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.max(1, Math.floor(viewport.width))}px`;
        canvas.style.height = `${Math.max(1, Math.floor(viewport.height))}px`;

        const renderTask = page.render({
          canvasContext: ctx,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (renderTaskRef.current === renderTask) {
          renderTaskRef.current = null;
        }
      } catch (err) {
        if (isRenderCancelledError(err)) return;
        setError("Unable to render this PDF page. You can still download the file below.");
      }
    },
    []
  );

  // Load attachment whenever target changes
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    let createdBlobUrl: string | null = null;

    setLoading(true);
    setError("");
    setResolvedFileName(target.fileName);
    setResolvedMimeType(target.mimeType || "");
    setResolvedSizeBytes(target.fileSizeBytes ?? null);
    setCurrentPage(1);
    setPageInput("1");
    setTotalPages(1);
    setPdfScale(1.15);
    setFitToWidth(true);
    setImageBlobUrl(null);
    setImageZoom(1);
    setImageFitScreen(true);
    setDocxBlocks(null);
    setTextContent(null);
    setDocZoom(1);
    pdfDocRef.current = null;
    loadedBufferRef.current = null;

    const load = async () => {
      try {
        const result = await target.loadBuffer();
        if (cancelled) return;

        const fileName = result.fileName || target.fileName;
        const mimeType = result.mimeType || target.mimeType || "";
        loadedBufferRef.current = result.buffer;
        setResolvedFileName(fileName);
        setResolvedMimeType(mimeType);
        setResolvedSizeBytes(result.buffer.byteLength || target.fileSizeBytes || null);

        const kind = detectPreviewKind(fileName, mimeType);

        if (kind === "image") {
          const blob = new Blob([result.buffer], { type: mimeType || "image/png" });
          const url = URL.createObjectURL(blob);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          createdBlobUrl = url;
          setImageBlobUrl(url);
        } else if (kind === "pdf") {
          const pdfDoc = await loadPdfDocument(result.buffer);
          if (cancelled) {
            if (typeof pdfDoc?.destroy === "function") {
              void pdfDoc.destroy();
            }
            return;
          }
          pdfDocRef.current = pdfDoc;
          const numPages = Math.max(1, pdfDoc.numPages || 1);
          setTotalPages(numPages);
          setCurrentPage(1);
          setPageInput("1");
        } else if (kind === "docx") {
          const blocks = await parseDocxArrayBuffer(result.buffer);
          if (cancelled) return;
          setDocxBlocks(blocks);
        } else if (kind === "txt") {
          const decoded = new TextDecoder("utf-8").decode(new Uint8Array(result.buffer));
          if (cancelled) return;
          setTextContent(decoded);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not preview this attachment. Please download it instead."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (renderTaskRef.current && typeof renderTaskRef.current.cancel === "function") {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      if (pdfDocRef.current && typeof pdfDocRef.current.destroy === "function") {
        void pdfDocRef.current.destroy();
        pdfDocRef.current = null;
      }
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [target]);

  // Render PDF page when document finishes loading or controls/fullscreen change
  useEffect(() => {
    if (!loading && !error && previewKind === "pdf" && pdfDocRef.current) {
      void renderPdfPage(currentPage, pdfScale, fitToWidth);
    }
  }, [loading, error, previewKind, currentPage, pdfScale, fitToWidth, isFullscreen, renderPdfPage]);

  // Re-fit PDF width on window resize when Fit-to-Width is active
  useEffect(() => {
    if (!target || previewKind !== "pdf" || !fitToWidth) return;
    const handleResize = () => {
      if (pdfDocRef.current) {
        void renderPdfPage(currentPage, pdfScale, true);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [target, previewKind, fitToWidth, currentPage, pdfScale, renderPdfPage]);

  // Sync native fullscreen exit (e.g., user presses Esc in browser fullscreen)
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, [isFullscreen]);

  // Keyboard shortcuts (Escape closes or exits fullscreen; arrows paginate PDF)
  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
          if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
            void document.exitFullscreen().catch(() => {});
          }
        } else {
          onClose();
        }
      } else if (
        previewKind === "pdf" &&
        !loading &&
        document.activeElement?.tagName !== "INPUT"
      ) {
        if (e.key === "ArrowRight" && currentPage < totalPages) {
          const next = currentPage + 1;
          setCurrentPage(next);
          setPageInput(String(next));
        } else if (e.key === "ArrowLeft" && currentPage > 1) {
          const prev = currentPage - 1;
          setCurrentPage(prev);
          setPageInput(String(prev));
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, isFullscreen, onClose, previewKind, loading, currentPage, totalPages]);

  if (!target) return null;

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (next) {
      if (modalCardRef.current && typeof modalCardRef.current.requestFullscreen === "function") {
        void modalCardRef.current.requestFullscreen().catch(() => {
          // CSS full-viewport fallback remains active
        });
      }
    } else if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const handleClose = () => {
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      void document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
    onClose();
  };

  const handleDownload = async () => {
    try {
      if (loadedBufferRef.current) {
        triggerBlobDownload(
          loadedBufferRef.current,
          effectiveFileName,
          effectiveMimeType || "application/octet-stream"
        );
        return;
      }
      if (target.onDownload) {
        await target.onDownload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download attachment.");
    }
  };

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
  };

  const handlePageJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isFinite(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const ext = getFileExtension(effectiveFileName);
  const formattedSize = formatFileSize(resolvedSizeBytes);

  return (
    <div
      className={`att-modal-backdrop${isFullscreen ? " is-fullscreen" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Attachment preview: ${target.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen) {
          handleClose();
        }
      }}
    >
      <div
        ref={modalCardRef}
        className={`att-modal-card${isFullscreen ? " is-fullscreen" : ""}`}
        data-testid="attachment-preview-modal"
      >
        {/* Top Header */}
        <div className="att-modal-header">
          <div className="att-modal-title-wrap">
            <span className="att-modal-icon" aria-hidden="true">
              {previewKind === "image" ? <FileImage size={18} /> : <FileText size={18} />}
            </span>
            <div className="att-modal-meta">
              <h3 className="att-modal-title">{target.title}</h3>
              <div className="att-modal-submeta">
                <span className="att-modal-filename">{effectiveFileName}</span>
                <span className="att-format-pill">{kindBadgeLabel(previewKind, ext)}</span>
                {formattedSize && <span className="att-meta-size">{formattedSize}</span>}
              </div>
            </div>
          </div>

          <div className="att-modal-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit Full-Screen" : "Full-Screen"}
              title={isFullscreen ? "Exit Full-Screen" : "Full-Screen"}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              <span className="att-btn-label">{isFullscreen ? "Exit Full-Screen" : "Full-Screen"}</span>
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleDownload()}
              aria-label="Download attachment"
            >
              <Download size={15} />
              <span className="att-btn-label">Download</span>
            </button>

            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={handleClose}
              aria-label="Close preview"
            >
              <X size={15} />
              <span className="att-btn-label">Close</span>
            </button>
          </div>
        </div>

        {/* Viewer Controls Bar */}
        {!loading && !error && previewKind === "pdf" && (
          <div className="att-viewer-toolbar" data-testid="pdf-viewer-controls">
            <div className="att-toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
              >
                <ChevronLeft size={15} /> Prev
              </button>
              <form className="att-page-jump-form" onSubmit={handlePageJumpSubmit}>
                <span className="muted text-xs">Page</span>
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={handlePageJumpSubmit}
                  aria-label="Page number"
                  className="att-page-input"
                />
                <span className="muted text-xs" data-testid="att-pdf-page-count">
                  of {totalPages}
                </span>
              </form>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage >= totalPages}
                onClick={() => goToPage(currentPage + 1)}
              >
                Next <ChevronRight size={15} />
              </button>
            </div>

            <div className="att-toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom out"
                onClick={() => {
                  setFitToWidth(false);
                  setPdfScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
                }}
              >
                <ZoomOut size={15} />
              </button>
              <span className="att-zoom-readout" data-testid="att-zoom-level">
                {Math.round(pdfScale * 100)}%
              </span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom in"
                onClick={() => {
                  setFitToWidth(false);
                  setPdfScale((s) => Math.min(2.6, Number((s + 0.15).toFixed(2))));
                }}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                className={`btn btn-sm${fitToWidth ? " att-btn-active" : ""}`}
                onClick={() => setFitToWidth((prev) => !prev)}
              >
                <Scan size={14} /> Fit to Width
              </button>
            </div>
          </div>
        )}

        {!loading && !error && previewKind === "image" && (
          <div className="att-viewer-toolbar" data-testid="image-viewer-controls">
            <div className="att-toolbar-group">
              <span className="muted text-xs">Image Preview</span>
            </div>
            <div className="att-toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom out"
                onClick={() => {
                  setImageFitScreen(false);
                  setImageZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))));
                }}
              >
                <ZoomOut size={15} />
              </button>
              <span className="att-zoom-readout" data-testid="att-zoom-level">
                {imageFitScreen ? "Fit" : `${Math.round(imageZoom * 100)}%`}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom in"
                onClick={() => {
                  setImageFitScreen(false);
                  setImageZoom((z) => Math.min(3.0, Number((z + 0.25).toFixed(2))));
                }}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                className={`btn btn-sm${imageFitScreen ? " att-btn-active" : ""}`}
                onClick={() => {
                  setImageFitScreen(true);
                  setImageZoom(1);
                }}
              >
                <Scan size={14} /> Fit to Screen
              </button>
            </div>
          </div>
        )}

        {!loading && !error && (previewKind === "docx" || previewKind === "txt") && (
          <div className="att-viewer-toolbar" data-testid="document-viewer-controls">
            <div className="att-toolbar-group">
              <span className="muted text-xs">
                {previewKind === "docx" ? "Word Document Preview" : "Plain Text Preview"}
              </span>
            </div>
            <div className="att-toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom out"
                onClick={() => setDocZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
              >
                <ZoomOut size={15} />
              </button>
              <span className="att-zoom-readout">{Math.round(docZoom * 100)}%</span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom in"
                onClick={() => setDocZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDocZoom(1)}
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Viewer Stage */}
        <div ref={stageRef} className="att-viewer-stage">
          {loading && (
            <div className="att-state-box" role="status">
              <div className="att-spinner" aria-hidden="true" />
              <p>Loading attachment preview...</p>
            </div>
          )}

          {!loading && error && (
            <div className="att-state-box att-state-error" role="alert">
              <AlertCircle size={32} className="att-error-icon" aria-hidden="true" />
              <h4>Preview Unavailable</h4>
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleDownload()}
              >
                <Download size={15} /> Download File
              </button>
            </div>
          )}

          {!loading && !error && previewKind === "pdf" && (
            <div className="att-pdf-stage">
              <canvas ref={canvasRef} className="att-pdf-canvas" data-testid="att-pdf-canvas" />
            </div>
          )}

          {!loading && !error && previewKind === "image" && imageBlobUrl && (
            <div className={`att-image-stage${imageFitScreen ? " is-fit" : ""}`}>
              <img
                src={imageBlobUrl}
                alt={target.title}
                className={`att-preview-image${imageFitScreen ? " is-fit" : ""}`}
                style={imageFitScreen ? undefined : { transform: `scale(${imageZoom})` }}
              />
            </div>
          )}

          {!loading && !error && previewKind === "docx" && docxBlocks && (
            <div
              className="att-doc-sheet"
              style={{ fontSize: `${Math.round(docZoom * 100)}%` }}
              data-testid="att-docx-sheet"
            >
              {docxBlocks.length === 0 ? (
                <p className="muted">This document does not contain displayable text content.</p>
              ) : (
                docxBlocks.map((block, idx) => {
                  if (block.type === "heading") {
                    if (block.level === 1) return <h1 key={idx}>{renderDocxRuns(block.runs)}</h1>;
                    if (block.level === 2) return <h2 key={idx}>{renderDocxRuns(block.runs)}</h2>;
                    return <h3 key={idx}>{renderDocxRuns(block.runs)}</h3>;
                  }
                  if (block.type === "list-item") {
                    return (
                      <div key={idx} className="att-docx-list-item">
                        <span className="att-docx-bullet" aria-hidden="true">•</span>
                        <span>{renderDocxRuns(block.runs)}</span>
                      </div>
                    );
                  }
                  if (block.type === "table") {
                    return (
                      <div key={idx} className="att-docx-table-wrap">
                        <table className="att-docx-table">
                          <tbody>
                            {block.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx}>{renderDocxRuns(cell)}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  return <p key={idx}>{renderDocxRuns(block.runs)}</p>;
                })
              )}
            </div>
          )}

          {!loading && !error && previewKind === "txt" && textContent !== null && (
            <div
              className="att-doc-sheet att-txt-sheet"
              style={{ fontSize: `${Math.round(docZoom * 100)}%` }}
              data-testid="att-txt-sheet"
            >
              <pre className="att-txt-pre">{textContent}</pre>
            </div>
          )}

          {!loading && !error && (previewKind === "doc" || previewKind === "unsupported") && (
            <div className="att-state-box" data-testid="att-unsupported-state">
              <FileText size={36} className="muted" aria-hidden="true" />
              <h4>
                {previewKind === "doc"
                  ? "Legacy .DOC Preview Not Supported Inline"
                  : "Inline Preview Not Available"}
              </h4>
              <p className="muted">
                {previewKind === "doc"
                  ? "Legacy binary Microsoft Word (.doc) files cannot be rendered directly in the browser. Download the file to open it locally, or upload in .docx / .pdf format for inline preview."
                  : `This file format (${ext || effectiveMimeType || "unknown"}) cannot be previewed inline. You can download it to view on your device.`}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleDownload()}
              >
                <Download size={15} /> Download {effectiveFileName}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

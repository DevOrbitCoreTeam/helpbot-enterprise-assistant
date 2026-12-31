import React, { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@apollo/client";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Scan,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  fetchCourseMaterialArrayBuffer,
  fetchCourseMaterialBlobUrl,
} from "../graphql/client";
import { RECORD_MATERIAL_PAGE_PROGRESS_MUTATION } from "../graphql/operations";
import { isRenderCancelledError, loadPdfDocument } from "../utils/pdfLoader";

export interface ViewableMaterial {
  id: number;
  title: string;
  description?: string;
  kind: "pdf" | "image";
  fileName: string;
  totalPages: number;
  myProgress?: {
    pagesReadCount: number;
    totalPages: number;
    lastPageViewed: number;
    progressPercent: number;
    status: string;
  } | null;
}

interface PdfMaterialViewerModalProps {
  material: ViewableMaterial | null;
  trackProgress: boolean;
  onClose: () => void;
  onProgressUpdated?: () => void;
}

export const PdfMaterialViewerModal: React.FC<PdfMaterialViewerModalProps> = ({
  material,
  trackProgress,
  onClose,
  onProgressUpdated,
}) => {
  const [recordProgress] = useMutation(RECORD_MATERIAL_PAGE_PROGRESS_MUTATION);
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderTaskRef = useRef<any>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [fitToWidth, setFitToWidth] = useState(true);
  const [imageBlobUrl, setImageBlobUrl] = useState<string | null>(null);
  const [imageZoom, setImageZoom] = useState(1);
  const [imageFitScreen, setImageFitScreen] = useState(true);
  const [progressInfo, setProgressInfo] = useState<{
    pagesReadCount: number;
    totalPages: number;
    progressPercent: number;
    status: string;
  } | null>(null);

  const savePageProgress = useCallback(
    async (matId: number, pageNum: number, knownTotal: number) => {
      if (!trackProgress) return;
      try {
        const { data } = await recordProgress({
          variables: {
            input: {
              materialId: matId,
              pageNumber: pageNum,
              totalPages: knownTotal > 0 ? knownTotal : undefined,
            },
          },
        });
        if (data?.recordMaterialPageProgress) {
          setProgressInfo(data.recordMaterialPageProgress);
          onProgressUpdated?.();
        }
      } catch {
        // Non-blocking progress save failure
      }
    },
    [trackProgress, recordProgress, onProgressUpdated]
  );

  // Render active PDF page to canvas using PDF.js (cancels any in-flight render safely)
  const renderPdfPage = useCallback(
    async (pageNum: number, zoomScale: number, useFitWidth: boolean) => {
      const pdfDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (!pdfDoc || !canvas) return;

      if (renderTaskRef.current && typeof renderTaskRef.current.cancel === "function") {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }

      try {
        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        let effectiveScale = zoomScale;
        if (useFitWidth && stageRef.current && baseViewport.width > 0) {
          const availableWidth = Math.max(260, stageRef.current.clientWidth - 48);
          effectiveScale = Number(
            Math.min(2.4, Math.max(0.5, availableWidth / baseViewport.width)).toFixed(2)
          );
          if (Math.abs(effectiveScale - zoomScale) > 0.02) {
            setScale(effectiveScale);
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
        setError("Failed to render PDF page. You can still download the file.");
      }
    },
    []
  );

  useEffect(() => {
    if (!material) return;
    let cancelled = false;
    let createdBlobUrl: string | null = null;

    setError("");
    setLoading(true);
    setImageBlobUrl(null);
    setImageZoom(1);
    setImageFitScreen(true);
    setFitToWidth(true);
    pdfDocRef.current = null;

    const initialPage = Math.max(1, material.myProgress?.lastPageViewed || 1);
    setCurrentPage(initialPage);
    setTotalPages(Math.max(1, material.totalPages || 1));
    setProgressInfo(
      material.myProgress
        ? {
            pagesReadCount: material.myProgress.pagesReadCount,
            totalPages: material.myProgress.totalPages,
            progressPercent: material.myProgress.progressPercent,
            status: material.myProgress.status,
          }
        : null
    );

    const load = async () => {
      try {
        if (material.kind === "image") {
          const url = await fetchCourseMaterialBlobUrl(material.id, false);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          createdBlobUrl = url;
          setImageBlobUrl(url);
          setTotalPages(1);
          setCurrentPage(1);
          await savePageProgress(material.id, 1, 1);
        } else {
          const arrayBuffer = await fetchCourseMaterialArrayBuffer(material.id);
          if (cancelled) return;
          const pdfDoc = await loadPdfDocument(arrayBuffer);
          if (cancelled) {
            if (typeof pdfDoc?.destroy === "function") {
              void pdfDoc.destroy();
            }
            return;
          }
          pdfDocRef.current = pdfDoc;
          const numPages = Math.max(1, pdfDoc.numPages || material.totalPages || 1);
          const clampedStart = Math.min(initialPage, numPages);
          setTotalPages(numPages);
          setCurrentPage(clampedStart);
          await savePageProgress(material.id, clampedStart, numPages);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not preview this study material. Please download it instead."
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material?.id]);

  // Re-render when page, zoom, fit-to-width, or fullscreen changes
  useEffect(() => {
    if (material?.kind === "pdf" && pdfDocRef.current && !loading && !error) {
      void renderPdfPage(currentPage, scale, fitToWidth);
    }
  }, [scale, currentPage, fitToWidth, isFullscreen, material?.kind, loading, error, renderPdfPage]);

  // Sync native fullscreen exit
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, [isFullscreen]);

  // Escape key closes fullscreen first, then modal
  useEffect(() => {
    if (!material) return;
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
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [material, isFullscreen, onClose]);

  if (!material) return null;

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (next) {
      if (modalCardRef.current && typeof modalCardRef.current.requestFullscreen === "function") {
        void modalCardRef.current.requestFullscreen().catch(() => {});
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

  const goToPage = async (nextPage: number) => {
    const clamped = Math.max(1, Math.min(nextPage, totalPages));
    setCurrentPage(clamped);
    await savePageProgress(material.id, clamped, totalPages);
  };

  const handleDownload = async () => {
    try {
      const url = await fetchCourseMaterialBlobUrl(material.id, true);
      const a = document.createElement("a");
      a.href = url;
      a.download = material.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    }
  };

  return (
    <div
      className={`lms-modal-backdrop${isFullscreen ? " att-modal-backdrop is-fullscreen" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Study material viewer: ${material.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen) {
          handleClose();
        }
      }}
    >
      <div
        ref={modalCardRef}
        className={`lms-modal lms-viewer-modal${isFullscreen ? " att-modal-card is-fullscreen" : ""}`}
      >
        <div className="lms-modal-header">
          <div>
            <h3>{material.title}</h3>
            <p className="card-subtitle">
              {material.fileName}
              {material.kind === "pdf" ? ` · ${totalPages} page${totalPages === 1 ? "" : "s"}` : " · Image"}
            </p>
          </div>
          <div className="toolbar">
            <button
              type="button"
              className="btn btn-sm"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit Full-Screen" : "Full-Screen"}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              {isFullscreen ? "Exit Full-Screen" : "Full-Screen"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void handleDownload()}>
              <Download size={15} /> Download
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={handleClose}
              aria-label="Close viewer"
            >
              <X size={16} /> Close
            </button>
          </div>
        </div>

        {trackProgress && progressInfo && material.kind === "pdf" && (
          <div className="lms-viewer-progress-strip">
            <div className="lms-viewer-progress-meta">
              <span>
                Reading Progress: <strong>{progressInfo.pagesReadCount}</strong> /{" "}
                <strong>{progressInfo.totalPages}</strong> pages ({progressInfo.progressPercent}%)
              </span>
              <span
                className={`erp-badge ${
                  progressInfo.status === "Completed"
                    ? "erp-badge-success"
                    : progressInfo.status === "InProgress"
                      ? "erp-badge-warning"
                      : "erp-badge-neutral"
                }`}
              >
                {progressInfo.status}
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${progressInfo.progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {material.kind === "pdf" && (
          <div className="lms-viewer-controls">
            <div className="toolbar">
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage <= 1 || loading}
                onClick={() => void goToPage(currentPage - 1)}
              >
                <ChevronLeft size={15} /> Previous
              </button>
              <span className="lms-page-indicator" data-testid="pdf-page-indicator">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage >= totalPages || loading}
                onClick={() => void goToPage(currentPage + 1)}
              >
                Next <ChevronRight size={15} />
              </button>
            </div>
            <div className="toolbar">
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom out"
                onClick={() => {
                  setFitToWidth(false);
                  setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
                }}
              >
                <ZoomOut size={15} />
              </button>
              <span className="muted text-xs">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom in"
                onClick={() => {
                  setFitToWidth(false);
                  setScale((s) => Math.min(2.4, Number((s + 0.15).toFixed(2))));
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

        {material.kind === "image" && !loading && !error && (
          <div className="lms-viewer-controls">
            <span className="muted text-xs">Image Preview</span>
            <div className="toolbar">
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
              <span className="muted text-xs">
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

        <div ref={stageRef} className="lms-viewer-body">
          {error && (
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
          {loading && <div className="empty-state">Loading study material...</div>}

          {!loading && !error && material.kind === "image" && imageBlobUrl && (
            <div className={`att-image-stage${imageFitScreen ? " is-fit" : ""}`}>
              <img
                src={imageBlobUrl}
                alt={material.title}
                className={`att-preview-image${imageFitScreen ? " is-fit" : ""}`}
                style={imageFitScreen ? undefined : { transform: `scale(${imageZoom})` }}
              />
            </div>
          )}

          {!loading && !error && material.kind === "pdf" && (
            <div className="lms-pdf-canvas-stage">
              <canvas ref={canvasRef} className="lms-pdf-canvas" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

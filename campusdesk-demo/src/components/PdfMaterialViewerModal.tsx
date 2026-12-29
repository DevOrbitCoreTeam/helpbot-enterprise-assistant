import React, { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@apollo/client";
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  fetchCourseMaterialArrayBuffer,
  fetchCourseMaterialBlobUrl,
} from "../graphql/client";
import { RECORD_MATERIAL_PAGE_PROGRESS_MUTATION } from "../graphql/operations";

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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfDocRef = useRef<any>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [imageBlobUrl, setImageBlobUrl] = useState<string | null>(null);
  const [fallbackPdfUrl, setFallbackPdfUrl] = useState<string | null>(null);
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

  // Render active PDF page to canvas
  const renderPdfPage = useCallback(
    async (pageNum: number, zoomScale: number) => {
      const pdfDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (!pdfDoc || !canvas) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: zoomScale });
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: ctx, viewport }).promise;
      } catch {
        setError("Failed to render PDF page.");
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
    setFallbackPdfUrl(null);
    setImageBlobUrl(null);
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
          try {
            const pdfjs = await import("pdfjs-dist");
            if (pdfjs.GlobalWorkerOptions) {
              pdfjs.GlobalWorkerOptions.workerSrc = new URL(
                "pdfjs-dist/build/pdf.worker.min.mjs",
                import.meta.url
              ).toString();
            }
            const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
            const pdfDoc = await loadingTask.promise;
            if (cancelled) return;
            pdfDocRef.current = pdfDoc;
            const numPages = Math.max(1, pdfDoc.numPages || material.totalPages || 1);
            const clampedStart = Math.min(initialPage, numPages);
            setTotalPages(numPages);
            setCurrentPage(clampedStart);
            await renderPdfPage(clampedStart, scale);
            await savePageProgress(material.id, clampedStart, numPages);
          } catch {
            // Fallback to native browser PDF object if PDF.js worker cannot initialize
            const blob = new Blob([arrayBuffer], { type: "application/pdf" });
            const url = URL.createObjectURL(blob);
            if (cancelled) {
              URL.revokeObjectURL(url);
              return;
            }
            createdBlobUrl = url;
            setFallbackPdfUrl(url);
            await savePageProgress(material.id, initialPage, material.totalPages || 1);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load material.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material?.id]);

  // Re-render when zoom changes
  useEffect(() => {
    if (material?.kind === "pdf" && pdfDocRef.current && !loading) {
      void renderPdfPage(currentPage, scale);
    }
  }, [scale, currentPage, material?.kind, loading, renderPdfPage]);

  if (!material) return null;

  const goToPage = async (nextPage: number) => {
    const clamped = Math.max(1, Math.min(nextPage, totalPages));
    setCurrentPage(clamped);
    if (pdfDocRef.current) {
      await renderPdfPage(clamped, scale);
    }
    await savePageProgress(material.id, clamped, totalPages);
  };

  const handleDownload = async () => {
    try {
      const url = await fetchCourseMaterialBlobUrl(material.id, true);
      const a = document.createElement("a");
      a.href = url;
      a.download = material.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    }
  };

  return (
    <div
      className="lms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Study material viewer: ${material.title}`}
    >
      <div className="lms-modal lms-viewer-modal">
        <div className="lms-modal-header">
          <div>
            <h3>{material.title}</h3>
            <p className="card-subtitle">
              {material.fileName}
              {material.kind === "pdf" ? ` · ${totalPages} page${totalPages === 1 ? "" : "s"}` : " · Image"}
            </p>
          </div>
          <div className="toolbar">
            <button type="button" className="btn btn-sm" onClick={handleDownload}>
              <Download size={15} /> Download
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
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
                onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.2).toFixed(1))))}
              >
                <ZoomOut size={15} />
              </button>
              <span className="muted text-xs">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom in"
                onClick={() => setScale((s) => Math.min(2.4, Number((s + 0.2).toFixed(1))))}
              >
                <ZoomIn size={15} />
              </button>
            </div>
          </div>
        )}

        <div className="lms-viewer-body">
          {error && (
            <div className="notice-box danger" role="alert">
              {error}
            </div>
          )}
          {loading && <div className="empty-state">Loading study material...</div>}

          {!loading && !error && material.kind === "image" && imageBlobUrl && (
            <div className="lms-image-stage">
              <img
                src={imageBlobUrl}
                alt={material.title}
                className="lms-preview-img"
              />
            </div>
          )}

          {!loading && !error && material.kind === "pdf" && !fallbackPdfUrl && (
            <div className="lms-pdf-canvas-stage">
              <canvas ref={canvasRef} className="lms-pdf-canvas" />
            </div>
          )}

          {!loading && !error && material.kind === "pdf" && fallbackPdfUrl && (
            <object
              data={fallbackPdfUrl}
              type="application/pdf"
              className="lms-pdf-fallback-object"
              aria-label={material.title}
            >
              <div className="empty-state">
                Preview unavailable in this browser. Use the Download button above.
              </div>
            </object>
          )}
        </div>
      </div>
    </div>
  );
};

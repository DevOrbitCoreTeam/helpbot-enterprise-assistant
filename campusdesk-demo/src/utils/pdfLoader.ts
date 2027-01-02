import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

const PDF_HEADER_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

export function hasValidPdfHeader(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < PDF_HEADER_BYTES.length) return false;
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024));
  for (let i = 0; i <= bytes.length - PDF_HEADER_BYTES.length; i++) {
    if (
      bytes[i] === PDF_HEADER_BYTES[0] &&
      bytes[i + 1] === PDF_HEADER_BYTES[1] &&
      bytes[i + 2] === PDF_HEADER_BYTES[2] &&
      bytes[i + 3] === PDF_HEADER_BYTES[3] &&
      bytes[i + 4] === PDF_HEADER_BYTES[4]
    ) {
      return true;
    }
  }
  return false;
}

export function isRenderCancelledError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  return name === "RenderingCancelledException";
}

/**
 * Loads a PDF binary buffer via PDF.js using the Vite-bundled worker asset URL.
 * Validates the PDF header first so corrupted/HTML/JSON payloads produce a clear error.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadPdfDocument(buffer: ArrayBuffer): Promise<any> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error("This PDF file is empty and cannot be previewed.");
  }
  if (!hasValidPdfHeader(buffer)) {
    throw new Error(
      "This file is not a valid or readable PDF document. It may be corrupted — try downloading it or re-uploading a valid PDF."
    );
  }

  const pdfjs = await import("pdfjs-dist");
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }

  // Pass an independent copy so the caller's original ArrayBuffer remains intact for downloads
  const pdfBytes = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes,
    useSystemFonts: true,
    isEvalSupported: false,
  });

  try {
    return await loadingTask.promise;
  } catch (err) {
    const detail = err instanceof Error ? err.message : "";
    if (/password/i.test(detail)) {
      throw new Error(
        "This PDF is password-protected and cannot be previewed inline. Please download it to open locally."
      );
    }
    throw new Error(
      "Unable to open this PDF preview because the file appears corrupted or unsupported. You can still download the file."
    );
  }
}

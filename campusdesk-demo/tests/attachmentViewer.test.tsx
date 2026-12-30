import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "../src/components/AttachmentPreviewModal";

const mockRenderPromise = vi.fn(() => Promise.resolve());
const mockGetPage = vi.fn(async () => ({
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
  render: () => ({ promise: mockRenderPromise() }),
}));

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 3,
      getPage: mockGetPage,
    }),
  })),
}));

/**
 * Builds a minimal valid uncompressed ZIP archive containing a single file entry
 * (used to construct a real .docx ArrayBuffer with word/document.xml for testing).
 */
function buildSingleEntryStoredZip(entryPath: string, contentUtf8: string): ArrayBuffer {
  const encoder = new TextEncoder();
  const nameBytes = encoder.encode(entryPath);
  const dataBytes = encoder.encode(contentUtf8);

  const localHeaderSize = 30 + nameBytes.length;
  const centralHeaderSize = 46 + nameBytes.length;
  const eocdSize = 22;
  const totalSize = localHeaderSize + dataBytes.length + centralHeaderSize + eocdSize;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  let offset = 0;
  // Local file header
  view.setUint32(offset, 0x04034b50, true);
  view.setUint16(offset + 4, 20, true); // version
  view.setUint16(offset + 8, 0, true); // compression: stored (0)
  view.setUint32(offset + 18, dataBytes.length, true); // compressed size
  view.setUint32(offset + 22, dataBytes.length, true); // uncompressed size
  view.setUint16(offset + 26, nameBytes.length, true);
  out.set(nameBytes, offset + 30);
  offset += localHeaderSize;

  out.set(dataBytes, offset);
  offset += dataBytes.length;

  const centralDirOffset = offset;
  // Central directory header
  view.setUint32(offset, 0x02014b50, true);
  view.setUint16(offset + 4, 20, true);
  view.setUint16(offset + 6, 20, true);
  view.setUint16(offset + 10, 0, true); // stored
  view.setUint32(offset + 20, dataBytes.length, true);
  view.setUint32(offset + 24, dataBytes.length, true);
  view.setUint16(offset + 28, nameBytes.length, true);
  view.setUint32(offset + 42, 0, true); // local header offset
  out.set(nameBytes, offset + 46);
  offset += centralHeaderSize;

  // End of central directory
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, 1, true);
  view.setUint16(offset + 10, 1, true);
  view.setUint32(offset + 12, centralHeaderSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);

  return buf;
}

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom canvas 2d context stub
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    clearRect: vi.fn(),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  if (!URL.createObjectURL) {
    URL.createObjectURL = vi.fn(() => "blob:mock-url");
  }
  if (!URL.revokeObjectURL) {
    URL.revokeObjectURL = vi.fn();
  }
});

describe("AttachmentPreviewModal", () => {
  it("renders PDF attachments in a custom PDF.js modal with pagination, zoom, fit-to-width, fullscreen, and no iframe/object", async () => {
    const onClose = vi.fn();
    const target: AttachmentPreviewTarget = {
      title: "Semester Exam Circular",
      fileName: "exam-circular.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 2048,
      loadBuffer: async () => ({
        buffer: new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF").buffer,
        mimeType: "application/pdf",
        fileName: "exam-circular.pdf",
      }),
    };

    const { container } = render(<AttachmentPreviewModal target={target} onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByTestId("pdf-viewer-controls")).toBeTruthy();
    });

    expect(screen.getByText("Semester Exam Circular")).toBeTruthy();
    expect(screen.getByText("exam-circular.pdf")).toBeTruthy();
    expect(screen.getByTestId("att-pdf-page-count").textContent).toContain("of 3");
    expect(screen.getByTestId("att-pdf-canvas")).toBeTruthy();

    // Never uses browser native iframe or object PDF viewer
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("object")).toBeNull();

    // Page navigation
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await waitFor(() => {
      expect((screen.getByLabelText("Page number") as HTMLInputElement).value).toBe("2");
    });

    // Zoom in
    fireEvent.click(screen.getByLabelText("Zoom in"));
    expect(screen.getByTestId("att-zoom-level").textContent).toMatch(/%$/);

    // Full-Screen toggle & exit
    const modalCard = screen.getByTestId("attachment-preview-modal");
    fireEvent.click(screen.getByRole("button", { name: "Full-Screen" }));
    expect(modalCard.className).toContain("is-fullscreen");
    fireEvent.click(screen.getByRole("button", { name: "Exit Full-Screen" }));
    expect(modalCard.className).not.toContain("is-fullscreen");

    // Close modal
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders image attachments with zoom and fit-to-screen controls", async () => {
    const target: AttachmentPreviewTarget = {
      title: "Campus Event Poster",
      fileName: "poster.png",
      mimeType: "image/png",
      loadBuffer: async () => ({
        buffer: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer,
        mimeType: "image/png",
        fileName: "poster.png",
      }),
    };

    render(<AttachmentPreviewModal target={target} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId("image-viewer-controls")).toBeTruthy();
    });

    expect(screen.getByAltText("Campus Event Poster")).toBeTruthy();
    expect(screen.getByTestId("att-zoom-level").textContent).toBe("Fit");

    fireEvent.click(screen.getByLabelText("Zoom in"));
    expect(screen.getByTestId("att-zoom-level").textContent).toBe("125%");

    fireEvent.click(screen.getByRole("button", { name: /fit to screen/i }));
    expect(screen.getByTestId("att-zoom-level").textContent).toBe("Fit");
  });

  it("parses and renders DOCX documents inline without external redirection", async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p>
            <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
            <w:r><w:t>Department Circular</w:t></w:r>
          </w:p>
          <w:p>
            <w:r><w:rPr><w:b/></w:rPr><w:t>Lab schedule updated for Monday.</w:t></w:r>
          </w:p>
        </w:body>
      </w:document>`;
    const docxBuffer = buildSingleEntryStoredZip("word/document.xml", docXml);

    const target: AttachmentPreviewTarget = {
      title: "Lab Schedule",
      fileName: "lab-schedule.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      loadBuffer: async () => ({
        buffer: docxBuffer,
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        fileName: "lab-schedule.docx",
      }),
    };

    render(<AttachmentPreviewModal target={target} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId("att-docx-sheet")).toBeTruthy();
    });

    expect(screen.getByText("Department Circular")).toBeTruthy();
    expect(screen.getByText("Lab schedule updated for Monday.")).toBeTruthy();
  });

  it("renders a clear fallback with Download option for legacy .doc or unsupported formats", async () => {
    const onDownload = vi.fn();
    const target: AttachmentPreviewTarget = {
      title: "Legacy Form",
      fileName: "legacy-form.doc",
      mimeType: "application/msword",
      loadBuffer: async () => ({
        buffer: new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).buffer,
        mimeType: "application/msword",
        fileName: "legacy-form.doc",
      }),
      onDownload,
    };

    render(<AttachmentPreviewModal target={target} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId("att-unsupported-state")).toBeTruthy();
    });
    expect(screen.getByText(/Legacy \.DOC Preview Not Supported Inline/i)).toBeTruthy();
  });

  it("renders an error state with Download option when loading fails", async () => {
    const target: AttachmentPreviewTarget = {
      title: "Broken File",
      fileName: "broken.pdf",
      mimeType: "application/pdf",
      loadBuffer: async () => {
        throw new Error("Attachment file is no longer available.");
      },
    };

    render(<AttachmentPreviewModal target={target} onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("Attachment file is no longer available.")).toBeTruthy();
  });
});

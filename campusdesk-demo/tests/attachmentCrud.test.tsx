import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deleteNoticeAttachment,
  fetchLibraryPdfBlobUrl,
  removeSubmissionAttachment,
  replaceCourseMaterialFile,
  replaceLibraryBookFile,
  uploadLibraryPdf,
} from "../src/graphql/client";

describe("Attachment CRUD API Client Contracts", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("uploadLibraryPdf posts to /api/library/upload (not /api/library)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 12, title: "Algorithms" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const fd = new FormData();
    fd.append("title", "Algorithms");
    fd.append("file", new File(["%PDF-1.4"], "algo.pdf", { type: "application/pdf" }));

    const result = await uploadLibraryPdf(fd);
    expect(result).toEqual({ id: 12, title: "Algorithms" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/library/upload");
    expect(init.method).toBe("POST");
  });

  it("replaceLibraryBookFile sends PUT /api/library/:bookId/file with multipart file", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 7, fileName: "revised.pdf", fileSizeBytes: 128 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const file = new File(["%PDF-1.4 revised"], "revised.pdf", { type: "application/pdf" });
    const res = await replaceLibraryBookFile(7, file);
    expect(res.fileName).toBe("revised.pdf");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/library/7/file");
    expect(init.method).toBe("PUT");
    expect(init.body).toBeInstanceOf(FormData);
  });

  it("deleteNoticeAttachment sends DELETE /api/notices/:noticeId/attachment", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 4, attachmentName: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const res = await deleteNoticeAttachment(4);
    expect(res.attachmentName).toBeNull();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/notices/4/attachment");
    expect(init.method).toBe("DELETE");
  });

  it("replaceCourseMaterialFile sends PUT /api/courses/materials/:materialId/file", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ id: 9, fileName: "slides-v2.pdf", kind: "pdf", totalPages: 5 }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const file = new File(["%PDF-1.4 v2"], "slides-v2.pdf", { type: "application/pdf" });
    const res = await replaceCourseMaterialFile(9, file);
    expect(res.fileName).toBe("slides-v2.pdf");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/courses/materials/9/file");
    expect(init.method).toBe("PUT");
  });

  it("removeSubmissionAttachment sends DELETE /api/assignments/:activityId/submission/file", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ removed: true, id: 15, activityId: 3 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    await removeSubmissionAttachment(3);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/assignments/3/submission/file");
    expect(init.method).toBe("DELETE");
  });

  it("surfaces backend JSON error messages on unauthorized or oversized requests", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "You do not have permission to access this file." }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      })
    ) as typeof fetch;

    await expect(fetchLibraryPdfBlobUrl(99, true)).rejects.toThrow(
      "You do not have permission to access this file."
    );
  });
});

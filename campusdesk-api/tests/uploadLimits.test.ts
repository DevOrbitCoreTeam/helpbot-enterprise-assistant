import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config/env.js";
import { validateAttachmentFile } from "../src/services/attachmentService.js";
import {
  getDefaultUploadLimitCatalog,
  parseValidatedMaxSizeMb,
  resolveCourseMaterialUploadLimitKey,
  resolveNoticeUploadLimitKey,
  updateUploadLimitSettings,
  listAdminUploadLimitSettings,
} from "../src/services/uploadLimitService.js";
import type { AuthenticatedUser } from "../src/security/session.js";

function makeActor(role: "super_admin" | "hod" | "professor" | "student" | "custom"): AuthenticatedUser {
  return {
    id: role === "super_admin" ? 1 : 2,
    username: `${role}.user`,
    email: `${role}@campusdesk.edu`,
    fullName: `Test ${role}`,
    role,
    userTypeId: 1,
    userTypeCode: role,
    userTypeName: role,
    isSuperAdmin: role === "super_admin",
    departmentId: 1,
    permissions: [],
    tokenHash: "test-token",
  };
}

describe("UploadLimitService — Permissions, Validation & Boundary Checks", () => {
  const config = loadConfig({
    maxPdfMb: 12,
    maxProfilePhotoMb: 6,
    maxMaterialMb: 28,
    maxAssignmentPdfMb: 16,
  });

  it("initializes all 9 actual upload locations preserving environment defaults", () => {
    const catalog = getDefaultUploadLimitCatalog(config);
    expect(catalog).toHaveLength(9);
    const byKey = new Map(catalog.map((c) => [c.settingKey, c]));
    expect(byKey.get("profile_photo")?.defaultMaxSizeMb).toBe(6);
    expect(byKey.get("library_pdf")?.defaultMaxSizeMb).toBe(12);
    expect(byKey.get("course_material_pdf")?.defaultMaxSizeMb).toBe(28);
    expect(byKey.get("assignment_handout_pdf")?.defaultMaxSizeMb).toBe(16);
    expect(byKey.get("assignment_submission_pdf")?.defaultMaxSizeMb).toBe(16);
  });

  it("blocks HOD, Professor, Student, Custom, and unauthenticated users from admin operations", async () => {
    const fakePrisma = {} as never;
    const unauthorized: Array<AuthenticatedUser | null> = [
      null,
      makeActor("hod"),
      makeActor("professor"),
      makeActor("student"),
      makeActor("custom"),
    ];

    for (const actor of unauthorized) {
      await expect(listAdminUploadLimitSettings(fakePrisma, config, actor)).rejects.toThrow();
      await expect(
        updateUploadLimitSettings(fakePrisma, config, actor, [
          { settingKey: "profile_photo", maxSizeMb: 20 },
        ])
      ).rejects.toThrow();
    }
  });

  it("validates 1..100 MB range strictly", () => {
    expect(parseValidatedMaxSizeMb(1, "Profile Photo")).toBe(1);
    expect(parseValidatedMaxSizeMb(100, "Profile Photo")).toBe(100);
    expect(() => parseValidatedMaxSizeMb("", "Profile Photo")).toThrow();
    expect(() => parseValidatedMaxSizeMb(0, "Profile Photo")).toThrow();
    expect(() => parseValidatedMaxSizeMb(-5, "Profile Photo")).toThrow();
    expect(() => parseValidatedMaxSizeMb(101, "Profile Photo")).toThrow();
    expect(() => parseValidatedMaxSizeMb(5.5, "Profile Photo")).toThrow();
  });

  it("maps notice and study material filenames to exact category keys", () => {
    expect(resolveNoticeUploadLimitKey("circular.pdf")).toBe("notice_pdf");
    expect(resolveNoticeUploadLimitKey("poster.png")).toBe("notice_image");
    expect(resolveNoticeUploadLimitKey("syllabus.docx")).toBe("notice_document");
    expect(resolveCourseMaterialUploadLimitKey("lecture.pdf")).toBe("course_material_pdf");
    expect(resolveCourseMaterialUploadLimitKey("diagram.webp")).toBe("course_material_image");
  });

  it("accepts files below and exactly at maxSizeMb and rejects files 1 byte above", () => {
    const pdfPrefix = Buffer.from("%PDF-1.7\n");
    const exact1Mb = Buffer.concat([pdfPrefix, Buffer.alloc(1024 * 1024 - pdfPrefix.length, 0x20)]);
    const over1Mb = Buffer.concat([exact1Mb, Buffer.from("x")]);

    const accepted = validateAttachmentFile({
      originalName: "guide.pdf",
      mimeType: "application/pdf",
      buffer: exact1Mb,
      allowedExtensions: [".pdf"],
      maxSizeMb: 1,
      label: "Library PDF",
    });
    expect(accepted.fileSizeBytes).toBe(1024 * 1024);

    expect(() =>
      validateAttachmentFile({
        originalName: "guide.pdf",
        mimeType: "application/pdf",
        buffer: over1Mb,
        allowedExtensions: [".pdf"],
        maxSizeMb: 1,
        label: "Library PDF",
      })
    ).toThrow(/exceeds maximum allowed size of 1 MB/i);
  });
});

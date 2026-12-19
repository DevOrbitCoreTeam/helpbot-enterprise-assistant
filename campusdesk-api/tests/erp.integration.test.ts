import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedDatabase } from "../prisma/seed.js";
import { migrateSqliteToMySql } from "../scripts/migrate-sqlite-to-mysql.js";
import { createApp, type AppInstance } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "mysql://campusdesk:campusdesk_dev_pw@127.0.0.1:3306/campusdesk_test";

async function gql(
  app: AppInstance["app"],
  query: string,
  variables: Record<string, unknown> = {},
  token?: string
) {
  const req = request(app).post("/graphql").send({ query, variables });
  if (token) req.set("Authorization", `Bearer ${token}`);
  return req;
}

async function loginAs(app: AppInstance["app"], identifier: string, password: string) {
  const res = await gql(
    app,
    `mutation Login($identifier: String!, $password: String!) {
      login(identifier: $identifier, password: $password) {
        accessToken
        user { id username role fullName }
      }
    }`,
    { identifier, password }
  );
  expect(res.status).toBe(200);
  expect(res.body.errors).toBeUndefined();
  return res.body.data.login as {
    accessToken: string;
    user: { id: number; username: string; role: string; fullName: string };
  };
}

describe("CampusDesk Academic ERP GraphQL API + HelpBot Bridge Integration", () => {
  let prisma: PrismaClient;
  let appInstance: AppInstance;
  let uploadsDir: string;
  let capturedHelpBotHeaders: Record<string, string> = {};
  let simulateHelpBotOffline = false;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
    uploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), "campusdesk-uploads-"));

    // Reset test database cleanly in FK order
    await prisma.auditLog.deleteMany();
    await prisma.examAnswer.deleteMany();
    await prisma.examAttempt.deleteMany();
    await prisma.examQuestion.deleteMany();
    await prisma.examAssignment.deleteMany();
    await prisma.examination.deleteMany();
    await prisma.paymentTransaction.deleteMany();
    await prisma.feeAssignment.deleteMany();
    await prisma.libraryBook.deleteMany();
    await prisma.activitySubmission.deleteMany();
    await prisma.courseActivity.deleteMany();
    await prisma.courseRegistration.deleteMany();
    await prisma.course.deleteMany();
    await prisma.profileApprovalHistory.deleteMany();
    await prisma.studentProfile.deleteMany();
    await prisma.professorProfile.deleteMany();
    await prisma.userSession.deleteMany();
    await prisma.user.deleteMany();
    await prisma.department.deleteMany();

    await seedDatabase(prisma, uploadsDir);

    const config = loadConfig({
      nodeEnv: "test",
      databaseUrl: TEST_DB_URL,
      secretKey: "test-secret-key-for-campusdesk-erp-integration-suite",
      tenantId: "campusdesk-test-tenant",
      helpbotInternalUrl: "http://127.0.0.1:8200",
      helpbotPublicBridgeUrl: "https://rc.example.me/helpbot",
      libraryUploadsDir: uploadsDir,
    });

    const mockHelpBotFetch: typeof fetch = async (input, init) => {
      if (simulateHelpBotOffline) {
        throw new Error("ECONNREFUSED");
      }
      const url = String(input);
      capturedHelpBotHeaders = {};
      if (init?.headers && typeof init.headers === "object") {
        for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
          capturedHelpBotHeaders[k.toLowerCase()] = v;
        }
      }
      if (url.endsWith("/api/widget-config")) {
        return new Response(
          JSON.stringify({
            api_base_url: "http://127.0.0.1:8200",
            widget_script_url: "http://127.0.0.1:8200/widget/src/helpbot-widget.js",
            widget_title: "HelpBot Assistant",
            accent_color: "#FE5000",
            ai_ready: true,
            identity_mode: "development-only",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/api/chat")) {
        return new Response(
          JSON.stringify({
            reply: "Mock HelpBot reply",
            echoed_actor: {
              tenant: capturedHelpBotHeaders["x-helpbot-tenant-id"],
              user: capturedHelpBotHeaders["x-helpbot-user-id"],
              role: capturedHelpBotHeaders["x-helpbot-user-role"],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    appInstance = await createApp({ prisma, config, helpbotFetch: mockHelpBotFetch });
  });

  afterAll(async () => {
    await appInstance.apollo.stop();
    await prisma.$disconnect();
    await fs.rm(uploadsDir, { recursive: true, force: true });
  });

  it("checks health and readiness endpoints", async () => {
    const h = await request(appInstance.app).get("/api/health");
    expect(h.status).toBe(200);
    expect(h.body.status).toBe("ok");

    const r = await request(appInstance.app).get("/api/ready");
    expect(r.status).toBe(200);
    expect(r.body.database).toBe("connected");
  });

  it("enforces authentication, session revocation, and RBAC", async () => {
    // Unauthenticated GraphQL query fails
    const unauth = await gql(appInstance.app, `query { me { id } }`);
    expect(unauth.body.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");

    // Invalid password fails
    const bad = await gql(
      appInstance.app,
      `mutation { login(identifier: "hod.admin", password: "WrongPassword123") { accessToken } }`
    );
    expect(bad.body.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");

    // Valid login + logout revokes session
    const stuAuth = await loginAs(appInstance.app, "stu.mayachen", "StudentPass@2026");
    const meOk = await gql(appInstance.app, `query { me { username role } }`, {}, stuAuth.accessToken);
    expect(meOk.body.data.me.username).toBe("stu.mayachen");

    // Student cannot list users (RBAC)
    const forbidden = await gql(appInstance.app, `query { users { id } }`, {}, stuAuth.accessToken);
    expect(forbidden.body.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    // Logout revokes token
    const out = await gql(appInstance.app, `mutation { logout { loggedOut } }`, {}, stuAuth.accessToken);
    expect(out.body.data.logout.loggedOut).toBe(true);

    const afterLogout = await gql(appInstance.app, `query { me { id } }`, {}, stuAuth.accessToken);
    expect(afterLogout.body.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });

  it("executes HOD user CRUD, password reset, and profile approval lifecycle", async () => {
    const hod = await loginAs(appInstance.app, "hod.admin", "HodPass@2026");

    // Create a new student user
    const createdRes = await gql(
      appInstance.app,
      `mutation CreateUser($input: UserCreateInput!) {
        createUser(input: $input) { id username role isActive memberCode }
      }`,
      {
        input: {
          username: "stu.tempuser",
          email: "tempuser@campusdesk.edu",
          password: "TempUser@2026",
          role: "student",
          fullName: "Temp Student",
          program: "B.Sc. Data Science",
          academicYear: "Year 1",
        },
      },
      hod.accessToken
    );
    expect(createdRes.body.errors).toBeUndefined();
    const newUserId = createdRes.body.data.createUser.id as number;

    // Reset password and verify login works with new password
    const resetRes = await gql(
      appInstance.app,
      `mutation($id: Int!, $pw: String!) { resetUserPassword(id: $id, newPassword: $pw) { reset } }`,
      { id: newUserId, pw: "NewTempPass@2026" },
      hod.accessToken
    );
    expect(resetRes.body.data.resetUserPassword.reset).toBe(true);

    const tempLogin = await loginAs(appInstance.app, "stu.tempuser", "NewTempPass@2026");

    // Student edits and submits profile
    await gql(
      appInstance.app,
      `mutation { updateMyProfile(input: { phone: "+1-555-7777", bio: "Ready for review" }) { status phone } }`,
      {},
      tempLogin.accessToken
    );
    const subRes = await gql(
      appInstance.app,
      `mutation { submitMyProfile { id status isEditable } }`,
      {},
      tempLogin.accessToken
    );
    const profileId = subRes.body.data.submitMyProfile.id as number;
    expect(subRes.body.data.submitMyProfile.status).toBe("Submitted");
    expect(subRes.body.data.submitMyProfile.isEditable).toBe(false);

    // Locked while Submitted
    const lockedEdit = await gql(
      appInstance.app,
      `mutation { updateMyProfile(input: { phone: "000" }) { id } }`,
      {},
      tempLogin.accessToken
    );
    expect(lockedEdit.body.errors?.[0]?.extensions?.code).toBe("CONFLICT");

    // HOD rejects with reason -> Student resubmits -> HOD approves -> HOD reopens
    const rejRes = await gql(
      appInstance.app,
      `mutation($id: Int!) { rejectProfile(profileType: student, profileId: $id, reason: "Add guardian info") { status rejectionReason } }`,
      { id: profileId },
      hod.accessToken
    );
    expect(rejRes.body.data.rejectProfile.status).toBe("Rejected");

    await gql(appInstance.app, `mutation { submitMyProfile { status } }`, {}, tempLogin.accessToken);
    const appRes = await gql(
      appInstance.app,
      `mutation($id: Int!) { approveProfile(profileType: student, profileId: $id) { status } }`,
      { id: profileId },
      hod.accessToken
    );
    expect(appRes.body.data.approveProfile.status).toBe("Approved");

    const reopenRes = await gql(
      appInstance.app,
      `mutation($id: Int!) { reopenProfile(profileType: student, profileId: $id) { status } }`,
      { id: profileId },
      hod.accessToken
    );
    expect(reopenRes.body.data.reopenProfile.status).toBe("Draft");

    // Delete temporary user
    const delRes = await gql(
      appInstance.app,
      `mutation($id: Int!) { deleteUser(id: $id) { deleted } }`,
      { id: newUserId },
      hod.accessToken
    );
    expect(delRes.body.data.deleteUser.deleted).toBe(true);
  });

  it("executes course registration, activity submission, and grading", async () => {
    const prof = await loginAs(appInstance.app, "prof.navarro", "ProfPass@2026");
    const stu = await loginAs(appInstance.app, "stu.mayachen", "StudentPass@2026");

    const coursesRes = await gql(appInstance.app, `query { courses { id code isRegistered } }`, {}, stu.accessToken);
    const cs218 = coursesRes.body.data.courses.find((c: { code: string }) => c.code === "CS-218");
    expect(cs218.isRegistered).toBe(false);

    // Register student for CS-218
    const reg1 = await gql(
      appInstance.app,
      `mutation($cid: Int!) { registerForCourse(courseId: $cid) { id status } }`,
      { cid: cs218.id },
      stu.accessToken
    );
    expect(reg1.body.data.registerForCourse.status).toBe("Registered");

    // Duplicate registration rejected
    const reg2 = await gql(
      appInstance.app,
      `mutation($cid: Int!) { registerForCourse(courseId: $cid) { id } }`,
      { cid: cs218.id },
      stu.accessToken
    );
    expect(reg2.body.errors?.[0]?.extensions?.code).toBe("CONFLICT");

    // Professor creates activity, student submits, professor grades
    const actRes = await gql(
      appInstance.app,
      `mutation($cid: Int!) {
        createActivity(courseId: $cid, input: {
          title: "GraphQL Security Lab",
          questions: ["Why must RBAC live on the server?"],
          maxMarks: 10
        }) { id }
      }`,
      { cid: cs218.id },
      prof.accessToken
    );
    const activityId = actRes.body.data.createActivity.id as number;

    const subRes = await gql(
      appInstance.app,
      `mutation($aid: Int!) { submitActivity(activityId: $aid, answers: ["Clients can be bypassed."]) { id courseProgressPercent } }`,
      { aid: activityId },
      stu.accessToken
    );
    expect(subRes.body.data.submitActivity.courseProgressPercent).toBe(100);
    const submissionId = subRes.body.data.submitActivity.id as number;

    const gradeRes = await gql(
      appInstance.app,
      `mutation($sid: Int!) { gradeSubmission(submissionId: $sid, marksAwarded: 9.5, feedback: "Well reasoned.") { status marksAwarded } }`,
      { sid: submissionId },
      prof.accessToken
    );
    expect(gradeRes.body.data.gradeSubmission.status).toBe("Graded");
    expect(gradeRes.body.data.gradeSubmission.marksAwarded).toBe(9.5);
  });

  it("enforces simulated fee payments with decimal precision and idempotency", async () => {
    const stu = await loginAs(appInstance.app, "stu.mayachen", "StudentPass@2026");

    const feesRes = await gql(
      appInstance.app,
      `query { feesDashboard { summary { outstandingBalance } fees { id title status balanceDue } } }`,
      {},
      stu.accessToken
    );
    const pendingFee = feesRes.body.data.feesDashboard.fees.find(
      (f: { status: string }) => f.status === "Pending"
    );
    expect(pendingFee).toBeDefined();

    // Simulated failure does not deduct balance
    const failRes = await gql(
      appInstance.app,
      `mutation($fid: Int!) { processDemoPayment(feeId: $fid, input: { amount: 100, outcome: "failure" }) { paymentStatus fee { balanceDue } } }`,
      { fid: pendingFee.id },
      stu.accessToken
    );
    expect(failRes.body.data.processDemoPayment.paymentStatus).toBe("Failed");
    expect(failRes.body.data.processDemoPayment.fee.balanceDue).toBe(250);

    // Simulated success with idempotency key
    const payRes1 = await gql(
      appInstance.app,
      `mutation($fid: Int!) { processDemoPayment(feeId: $fid, input: { amount: 100, outcome: "success", idempotencyKey: "idem-test-001" }) { paymentStatus transaction { receiptNumber isSimulated } fee { status balanceDue } } }`,
      { fid: pendingFee.id },
      stu.accessToken
    );
    expect(payRes1.body.data.processDemoPayment.paymentStatus).toBe("Success");
    expect(payRes1.body.data.processDemoPayment.transaction.isSimulated).toBe(true);
    expect(payRes1.body.data.processDemoPayment.fee.balanceDue).toBe(150);

    // Replaying same idempotency key does NOT double-charge
    const payRes2 = await gql(
      appInstance.app,
      `mutation($fid: Int!) { processDemoPayment(feeId: $fid, input: { amount: 100, outcome: "success", idempotencyKey: "idem-test-001" }) { transaction { receiptNumber } fee { balanceDue } } }`,
      { fid: pendingFee.id },
      stu.accessToken
    );
    expect(payRes2.body.data.processDemoPayment.transaction.receiptNumber).toBe(
      payRes1.body.data.processDemoPayment.transaction.receiptNumber
    );
    expect(payRes2.body.data.processDemoPayment.fee.balanceDue).toBe(150);

    // Overpayment rejected
    const overRes = await gql(
      appInstance.app,
      `mutation($fid: Int!) { processDemoPayment(feeId: $fid, input: { amount: 999, outcome: "success" }) { paymentStatus } }`,
      { fid: pendingFee.id },
      stu.accessToken
    );
    expect(overRes.body.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
  });

  it("enforces online exam attempt, auto-grading, result hiding, evaluation, and publication", async () => {
    const prof = await loginAs(appInstance.app, "prof.navarro", "ProfPass@2026");
    const stu = await loginAs(appInstance.app, "stu.mayachen", "StudentPass@2026");

    const examsRes = await gql(appInstance.app, `query { exams { id title } }`, {}, stu.accessToken);
    const examId = examsRes.body.data.exams[0].id as number;

    // Student cannot see correctAnswer
    const detailBefore = await gql(
      appInstance.app,
      `query($id: Int!) { exam(id: $id) { id questions { id questionType correctAnswer marks } } }`,
      { id: examId },
      stu.accessToken
    );
    const questions = detailBefore.body.data.exam.questions as Array<{
      id: number;
      questionType: string;
      correctAnswer: string | null;
    }>;
    expect(questions.every((q) => q.correctAnswer === null)).toBe(true);

    // Start, save progress, and submit
    const startRes = await gql(
      appInstance.app,
      `mutation($eid: Int!) { startExamAttempt(examId: $eid) { id status } }`,
      { eid: examId },
      stu.accessToken
    );
    const attemptId = startRes.body.data.startExamAttempt.id as number;

    const answers = questions.map((q) => ({
      questionId: q.id,
      answerText:
        q.questionType === "mcq"
          ? "O(log n)"
          : q.questionType === "true_false"
          ? "True"
          : "Stack is LIFO (call stack), Queue is FIFO (task scheduling).",
    }));

    const saveRes = await gql(
      appInstance.app,
      `mutation($eid: Int!, $ans: [ExamAnswerInput!]!) { saveExamProgress(examId: $eid, answers: $ans) { saved } }`,
      { eid: examId, ans: answers },
      stu.accessToken
    );
    expect(saveRes.body.data.saveExamProgress.saved).toBe(true);

    const submitRes = await gql(
      appInstance.app,
      `mutation($eid: Int!, $ans: [ExamAnswerInput!]!) { submitExamAttempt(examId: $eid, answers: $ans) { submitted attemptStatus } }`,
      { eid: examId, ans: answers },
      stu.accessToken
    );
    expect(submitRes.body.data.submitExamAttempt.attemptStatus).toBe("Submitted");

    // Replacing exam questions is blocked once attempts exist
    const blockReplace = await gql(
      appInstance.app,
      `mutation($eid: Int!) { updateExam(id: $eid, input: { questions: [{ questionType: mcq, prompt: "New?", options: ["A"], correctAnswer: "A", marks: 1 }] }) { id } }`,
      { eid: examId },
      prof.accessToken
    );
    expect(blockReplace.body.errors?.[0]?.extensions?.code).toBe("CONFLICT");

    // Scores hidden from student before resultsPublished
    const hiddenDetail = await gql(
      appInstance.app,
      `query($id: Int!) { exam(id: $id) { resultsPublished myAttempt { totalScore } } }`,
      { id: examId },
      stu.accessToken
    );
    expect(hiddenDetail.body.data.exam.myAttempt.totalScore).toBeNull();

    // Professor evaluates short answer and publishes results
    const shortQ = questions.find((q) => q.questionType === "short_answer")!;
    const evalRes = await gql(
      appInstance.app,
      `mutation($aid: Int!, $qid: Int!) { evaluateExamAttempt(attemptId: $aid, evaluations: [{ questionId: $qid, marksAwarded: 9, feedback: "Clear explanation" }]) { status totalScore } }`,
      { aid: attemptId, qid: shortQ.id },
      prof.accessToken
    );
    expect(evalRes.body.data.evaluateExamAttempt.status).toBe("Evaluated");
    expect(evalRes.body.data.evaluateExamAttempt.totalScore).toBe(19);

    await gql(
      appInstance.app,
      `mutation($eid: Int!) { publishExamResults(examId: $eid) { resultsPublished } }`,
      { eid: examId },
      prof.accessToken
    );

    const publishedDetail = await gql(
      appInstance.app,
      `query($id: Int!) { exam(id: $id) { resultsPublished myAttempt { totalScore } } }`,
      { id: examId },
      stu.accessToken
    );
    expect(publishedDetail.body.data.exam.myAttempt.totalScore).toBe(19);
  });

  it("validates PDF uploads and blocks unauthenticated or query-token PDF access", async () => {
    const prof = await loginAs(appInstance.app, "prof.navarro", "ProfPass@2026");

    // Reject spoofed non-PDF file
    const badPdf = await request(appInstance.app)
      .post("/api/library/upload")
      .set("Authorization", `Bearer ${prof.accessToken}`)
      .field("title", "Fake PDF")
      .attach("file", Buffer.from("NOT_A_PDF"), "fake.pdf");
    expect(badPdf.status).toBe(400);

    // Accept valid PDF
    const goodPdf = await request(appInstance.app)
      .post("/api/library/upload")
      .set("Authorization", `Bearer ${prof.accessToken}`)
      .field("title", "GraphQL Architecture Guide")
      .field("subject", "Systems")
      .attach("file", Buffer.from("%PDF-1.4\n%%EOF\n"), "guide.pdf");
    expect(goodPdf.status).toBe(201);
    const bookId = goodPdf.body.id as number;

    // Reject ?token= query param auth (AUDIT-003)
    const queryTokenDenied = await request(appInstance.app).get(
      `/api/library/${bookId}/file?token=${prof.accessToken}`
    );
    expect(queryTokenDenied.status).toBe(401);

    // Allow authenticated Bearer streaming
    const okStream = await request(appInstance.app)
      .get(`/api/library/${bookId}/file`)
      .set("Authorization", `Bearer ${prof.accessToken}`);
    expect(okStream.status).toBe(200);
    expect(okStream.headers["content-type"]).toContain("application/pdf");

    // Delete cleans up record
    const delBook = await gql(
      appInstance.app,
      `mutation($id: Int!) { deleteLibraryBook(id: $id) { deleted } }`,
      { id: bookId },
      prof.accessToken
    );
    expect(delBook.body.data.deleteLibraryBook.deleted).toBe(true);
  });

  it("secures the external HelpBot bridge against forged headers, unauthorized roles, and outages", async () => {
    const stu = await loginAs(appInstance.app, "stu.mayachen", "StudentPass@2026");

    // Unauthenticated chat blocked
    const unauthChat = await request(appInstance.app)
      .post("/helpbot/api/chat")
      .set("X-HelpBot-User-Id", "hod-1")
      .set("X-HelpBot-User-Role", "admin")
      .send({ message: "hello" });
    expect(unauthChat.status).toBe(401);

    // Authenticated student sending forged HOD/admin headers -> overwritten with real student identity
    const forgedChat = await request(appInstance.app)
      .post("/helpbot/api/chat")
      .set("Authorization", `Bearer ${stu.accessToken}`)
      .set("X-HelpBot-Tenant-Id", "evil-tenant")
      .set("X-HelpBot-User-Id", "hod-999")
      .set("X-HelpBot-User-Role", "admin")
      .send({ message: "how do I pay fees?" });
    expect(forgedChat.status).toBe(200);
    expect(forgedChat.body.echoed_actor).toEqual({
      tenant: "campusdesk-test-tenant",
      user: `student-${stu.user.id}`,
      role: "student",
    });

    // Non-HOD blocked from codebase intelligence admin endpoint
    const codebaseBlocked = await request(appInstance.app)
      .get("/helpbot/api/codebase/status")
      .set("Authorization", `Bearer ${stu.accessToken}`);
    expect(codebaseBlocked.status).toBe(403);

    // /helpbot/api/widget-config rewrites private internal URL to public bridge URL
    const cfg = await request(appInstance.app)
      .get("/helpbot/api/widget-config")
      .set("Authorization", `Bearer ${stu.accessToken}`);
    expect(cfg.status).toBe(200);
    expect(cfg.body.api_base_url).toBe("https://rc.example.me/helpbot");
    expect(cfg.body.widget_script_url).toBe("https://rc.example.me/helpbot/widget/src/helpbot-widget.js");
    expect(cfg.body.identity_mode).toBe("verified-bridge");

    // HelpBot outage returns 503 while ERP stays healthy
    simulateHelpBotOffline = true;
    const offline = await request(appInstance.app)
      .post("/helpbot/api/chat")
      .set("Authorization", `Bearer ${stu.accessToken}`)
      .send({ message: "test" });
    expect(offline.status).toBe(503);
    const erpHealth = await request(appInstance.app).get("/api/health");
    expect(erpHealth.status).toBe(200);
    simulateHelpBotOffline = false;
  });

  it("migrates legacy SQLite ERP database into MySQL cleanly and idempotently", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "campusdesk-sqlite-src-"));
    const sqliteDbPath = path.join(tmpDir, "legacy.db");
    const legacyBackendDir = path.resolve(process.cwd(), "../campusdesk-demo/backend");

    execFileSync("python3", ["scripts/seed_erp.py"], {
      cwd: legacyBackendDir,
      env: { ...process.env, ERP_DATABASE_PATH: sqliteDbPath, ERP_LIBRARY_UPLOADS_DIR: path.join(tmpDir, "pdfs") },
    });

    // Clear MySQL test DB before migration test
    await prisma.auditLog.deleteMany();
    await prisma.examAnswer.deleteMany();
    await prisma.examAttempt.deleteMany();
    await prisma.examQuestion.deleteMany();
    await prisma.examAssignment.deleteMany();
    await prisma.examination.deleteMany();
    await prisma.paymentTransaction.deleteMany();
    await prisma.feeAssignment.deleteMany();
    await prisma.libraryBook.deleteMany();
    await prisma.activitySubmission.deleteMany();
    await prisma.courseActivity.deleteMany();
    await prisma.courseRegistration.deleteMany();
    await prisma.course.deleteMany();
    await prisma.profileApprovalHistory.deleteMany();
    await prisma.studentProfile.deleteMany();
    await prisma.professorProfile.deleteMany();
    await prisma.userSession.deleteMany();
    await prisma.user.deleteMany();
    await prisma.department.deleteMany();

    // Dry run writes nothing
    const dryReport = await migrateSqliteToMySql({
      sourcePath: sqliteDbPath,
      dryRun: true,
      prisma,
    });
    expect(dryReport.tables.users.sourceCount).toBe(3);
    expect(dryReport.tables.users.destinationCount).toBe(0);

    // Live migration
    const liveReport = await migrateSqliteToMySql({
      sourcePath: sqliteDbPath,
      dryRun: false,
      prisma,
    });
    expect(liveReport.tables.users.destinationCount).toBe(3);
    expect(liveReport.tables.courses.destinationCount).toBe(2);
    expect(liveReport.feeTotals.destinationAssigned).toBe(liveReport.feeTotals.sourceAssigned);

    // Idempotent second run does not duplicate rows
    const rerunReport = await migrateSqliteToMySql({
      sourcePath: sqliteDbPath,
      dryRun: false,
      prisma,
    });
    expect(rerunReport.tables.users.destinationCount).toBe(3);

    // Legacy Python PBKDF2 hash verifies seamlessly in Node.js API!
    const migratedLogin = await loginAs(appInstance.app, "hod.admin", "HodPass@2026");
    expect(migratedLogin.user.role).toBe("hod");

    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});

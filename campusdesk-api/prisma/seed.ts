/**
 * Idempotent development-only seed script for CampusDesk Academic ERP (MySQL/Prisma).
 * Never auto-seeds production environments.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Prisma, PrismaClient } from "@prisma/client";
import { loadConfig } from "../src/config/env.js";
import { hashPassword } from "../src/security/password.js";
import { ensurePermissionsInitialized } from "../src/services/accessControlService.js";
import { ensureDefaultUploadLimitSettings } from "../src/services/uploadLimitService.js";

const SAMPLE_PDF_BYTES = await fs.readFile(path.resolve("data/library_pdfs/Algorithms_Reference_Guide.pdf"));

export async function seedDatabase(prisma: PrismaClient, uploadsDir: string) {
  await fs.mkdir(uploadsDir, { recursive: true });

  // 0. Ensure built-in user types and full permission catalog exist idempotently
  await ensurePermissionsInitialized(prisma);
  await ensureDefaultUploadLimitSettings(prisma, loadConfig());

  const superAdminPw = process.env.SEED_SUPERADMIN_PASSWORD || "SuperAdminPass@2026";
  const hodPw = process.env.SEED_HOD_PASSWORD || "HodPass@2026";
  const profPw = process.env.SEED_PROF_PASSWORD || "ProfPass@2026";
  const studentPw = process.env.SEED_STUDENT_PASSWORD || "StudentPass@2026";

  // 1. Departments
  const deptSpecs = [
    { code: "CSE", name: "Computer Science & Engineering" },
    { code: "ECE", name: "Electronics & Communication" },
    { code: "DS", name: "Data Science & Analytics" },
  ];
  for (const d of deptSpecs) {
    await prisma.department.upsert({
      where: { code: d.code },
      create: d,
      update: {},
    });
  }
  const cse = await prisma.department.findUniqueOrThrow({ where: { code: "CSE" } });

  const userTypes = await prisma.userType.findMany({
    where: { code: { in: ["super_admin", "hod", "professor", "student"] } },
  });
  const typeIdByCode = new Map(userTypes.map((ut) => [ut.code, ut.id]));

  // 2. Users
  async function upsertUser(
    username: string,
    email: string,
    password: string,
    role: "super_admin" | "hod" | "professor" | "student",
    fullName: string
  ) {
    const userTypeId = typeIdByCode.get(role) ?? null;
    return prisma.user.upsert({
      where: { username },
      create: {
        username,
        email,
        passwordHash: hashPassword(password),
        role,
        userTypeId,
        fullName,
        departmentId: cse.id,
        isActive: true,
      },
      update: {
        ...(userTypeId ? { userTypeId } : {}),
      },
    });
  }

  const superAdmin = await upsertUser(
    "super.admin",
    "superadmin@campusdesk.edu",
    superAdminPw,
    "super_admin",
    "Dr. Vikram Rao"
  );
  const hod = await upsertUser("hod.admin", "hod@campusdesk.edu", hodPw, "hod", "Dr. Aravind Deshmukh");
  const prof = await upsertUser("prof.navarro", "elena.navarro@campusdesk.edu", profPw, "professor", "Dr. Elena Navarro");
  const stu = await upsertUser("stu.mayachen", "maya.chen@campusdesk.edu", studentPw, "student", "Maya Chen");

  // 3. Profiles
  await prisma.professorProfile.upsert({
    where: { userId: prof.id },
    create: {
      userId: prof.id,
      professorCode: "PROF-1001",
      phone: "+1-555-0142",
      officeLocation: "Engineering Block B, Room 312",
      designation: "Associate Professor",
      qualification: "Ph.D. Computer Science",
      specialization: "Algorithms & Distributed Systems",
      bio: "Faculty lead for undergraduate systems and algorithm design.",
      status: "Draft",
    },
    update: {},
  });

  await prisma.studentProfile.upsert({
    where: { userId: stu.id },
    create: {
      userId: stu.id,
      studentCode: "STU-2026-001",
      phone: "+1-555-0198",
      address: "Northridge Residence Hall, Suite 4B",
      program: "B.Sc. Computer Science",
      academicYear: "Year 2 (2026-2027)",
      guardianContact: "Li Chen (+1-555-0199)",
      bio: "Focused on software architecture and applied data systems.",
      status: "Draft",
    },
    update: {},
  });

  // 4. Courses
  const cs204 = await prisma.course.upsert({
    where: { code: "CS-204" },
    create: {
      code: "CS-204",
      name: "Data Structures & Algorithms",
      description: "Core algorithmic paradigms, graph traversal, dynamic programming, and complexity analysis.",
      departmentId: cse.id,
      professorId: prof.id,
      academicYear: "2026-2027",
      duration: "16 Weeks",
      learningMaterial:
        "Module 1: Asymptotic Complexity & Recurrences\nModule 2: Balanced Trees & Heaps\nModule 3: Graph Algorithms & Shortest Paths",
      status: "Published",
    },
    update: {},
  });

  await prisma.course.upsert({
    where: { code: "CS-218" },
    create: {
      code: "CS-218",
      name: "Enterprise Web Systems",
      description: "GraphQL API design, relational data modeling, authentication, and scalable frontend engineering.",
      departmentId: cse.id,
      professorId: prof.id,
      academicYear: "2026-2027",
      duration: "14 Weeks",
      learningMaterial:
        "Module 1: GraphQL & HTTP Contracts\nModule 2: Relational Schemas & RBAC\nModule 3: Reactive SPA Patterns",
      status: "Published",
    },
    update: {},
  });

  await prisma.courseRegistration.upsert({
    where: { courseId_studentId: { courseId: cs204.id, studentId: stu.id } },
    create: { courseId: cs204.id, studentId: stu.id, status: "Registered", progressPercent: 0 },
    update: {},
  });

  // 5. Course Activity
  const existingAct = await prisma.courseActivity.findFirst({ where: { courseId: cs204.id } });
  if (!existingAct) {
    await prisma.courseActivity.create({
      data: {
        courseId: cs204.id,
        title: "Activity 1: Time Complexity & Graph Representations",
        instructions: "Answer both questions concisely in your own words.",
        questionsJson: [
          "Compare adjacency list and adjacency matrix representations for sparse graphs.",
          "Explain why Dijkstra's algorithm requires non-negative edge weights.",
        ],
        maxMarks: new Prisma.Decimal("20.00"),
        deadline: "2026-12-20",
        isPublished: true,
        createdBy: prof.id,
      },
    });
  }

  // 6. Library Book (stored directly in database attachments table)
  const existingBook = await prisma.libraryBook.findFirst();
  if (!existingBook) {
    const createdBook = await prisma.libraryBook.create({
      data: {
        title: "Algorithms & Data Structures Reference Guide",
        description: "Departmental study handbook covering complexity analysis, trees, and shortest-path algorithms.",
        subject: "Algorithms",
        departmentId: cse.id,
        fileName: "Algorithms_Reference_Guide.pdf",
        storedPath: "db:library-seed-algorithms-guide.pdf",
        fileSizeBytes: SAMPLE_PDF_BYTES.length,
        mimeType: "application/pdf",
        uploadedBy: prof.id,
      },
    });
    await prisma.attachment.create({
      data: {
        module: "library",
        recordId: createdBook.id,
        storageKey: "db:library-seed-algorithms-guide.pdf",
        fileName: "Algorithms_Reference_Guide.pdf",
        fileExtension: ".pdf",
        mimeType: "application/pdf",
        fileSizeBytes: SAMPLE_PDF_BYTES.length,
        content: SAMPLE_PDF_BYTES,
        uploadedBy: prof.id,
      },
    });
  }

  // 7. Fee Assignments & Demo Receipt
  const existingFee = await prisma.feeAssignment.findFirst({ where: { studentId: stu.id } });
  if (!existingFee) {
    const paidFee = await prisma.feeAssignment.create({
      data: {
        studentId: stu.id,
        assignedBy: prof.id,
        title: "Fall 2026 Tuition Fee",
        description: "Standard semester tuition assessment (12-18 credit band).",
        amount: new Prisma.Decimal("3200.00"),
        paidAmount: new Prisma.Decimal("3200.00"),
        dueDate: "2026-09-15",
        status: "Paid",
      },
    });
    await prisma.paymentTransaction.upsert({
      where: { receiptNumber: "DEMO-RCPT-20260910-SEED01" },
      create: {
        receiptNumber: "DEMO-RCPT-20260910-SEED01",
        feeAssignmentId: paidFee.id,
        studentId: stu.id,
        amount: new Prisma.Decimal("3200.00"),
        status: "Success",
        paymentMethodLabel: "Simulated Demo Gateway",
        isSimulated: true,
      },
      update: {},
    });
    await prisma.feeAssignment.create({
      data: {
        studentId: stu.id,
        assignedBy: prof.id,
        title: "Laboratory & Computing Access Fee",
        description: "Semester access to departmental compute labs and digital resources.",
        amount: new Prisma.Decimal("250.00"),
        paidAmount: new Prisma.Decimal("0.00"),
        dueDate: "2026-12-15",
        status: "Pending",
      },
    });
  }

  // 8. Online Examination
  const existingExam = await prisma.examination.findFirst({ where: { courseId: cs204.id } });
  if (!existingExam) {
    const now = Date.now();
    const exam = await prisma.examination.create({
      data: {
        courseId: cs204.id,
        title: "CS-204 Midterm Online Assessment",
        description: "Evaluates foundational understanding of Big-O complexity, trees, and graph traversal.",
        instructions:
          "Answer all 3 questions. Objective questions are auto-graded; short answers are evaluated by your professor.",
        durationMinutes: 45,
        startAt: new Date(now - 24 * 3600 * 1000),
        endAt: new Date(now + 30 * 24 * 3600 * 1000),
        isPublished: true,
        resultsPublished: false,
        createdBy: prof.id,
      },
    });
    await prisma.examAssignment.create({
      data: { examId: exam.id, studentId: stu.id },
    });
    await prisma.examQuestion.createMany({
      data: [
        {
          examId: exam.id,
          orderIndex: 0,
          questionType: "mcq",
          prompt: "What is the worst-case time complexity of binary search on a sorted array of n elements?",
          optionsJson: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
          correctAnswer: "O(log n)",
          marks: new Prisma.Decimal("5.00"),
        },
        {
          examId: exam.id,
          orderIndex: 1,
          questionType: "true_false",
          prompt: "Breadth-First Search (BFS) uses a Queue data structure to explore vertices level by level.",
          optionsJson: ["True", "False"],
          correctAnswer: "True",
          marks: new Prisma.Decimal("5.00"),
        },
        {
          examId: exam.id,
          orderIndex: 2,
          questionType: "short_answer",
          prompt: "Briefly explain the difference between a Stack and a Queue with one real-world software use case.",
          optionsJson: [],
          correctAnswer: "",
          marks: new Prisma.Decimal("10.00"),
        },
      ],
    });
  }

  return { superAdminId: superAdmin.id, hodId: hod.id, professorId: prof.id, studentId: stu.id };
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  const config = loadConfig();
  if (config.isProduction && process.env.ALLOW_PROD_SEED !== "true") {
    console.error("Refusing to seed production database without ALLOW_PROD_SEED=true.");
    process.exit(1);
  }
  const prisma = new PrismaClient();
  seedDatabase(prisma, config.libraryUploadsDir)
    .then((ids) => {
      console.log("CampusDesk MySQL database seeded successfully:", ids);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}

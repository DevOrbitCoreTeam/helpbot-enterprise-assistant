import crypto from "node:crypto";
import { Prisma, type FeeStatus, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

const feeCreateSchema = z.object({
  studentId: z.number().int().positive(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional().default(""),
  amount: z.number().positive(),
  dueDate: z.string().trim().min(4).max(40),
});

const feeUpdateSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  amount: z.number().positive().optional(),
  dueDate: z.string().trim().min(4).max(40).optional(),
});

const simulatedPaymentSchema = z.object({
  amount: z.number().positive(),
  outcome: z.enum(["success", "failure"]).optional().default("success"),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

function toMoneyCents(val: Prisma.Decimal | number | string): number {
  return Math.round(Number(val) * 100);
}

function centsToDecimal(cents: number): Prisma.Decimal {
  return new Prisma.Decimal((cents / 100).toFixed(2));
}

export async function listFees(prisma: PrismaClient, user: AuthenticatedUser) {
  const feeWhere =
    user.role === "student"
      ? { studentId: user.id }
      : user.role === "professor"
      ? { assignedBy: user.id }
      : {};

  const txnWhere =
    user.role === "student"
      ? { studentId: user.id }
      : user.role === "professor"
      ? { feeAssignment: { assignedBy: user.id } }
      : {};

  const [feesRaw, txnsRaw] = await Promise.all([
    prisma.feeAssignment.findMany({
      where: feeWhere,
      include: {
        student: {
          select: {
            fullName: true,
            studentProfile: { select: { studentCode: true } },
          },
        },
        assigner: { select: { fullName: true } },
      },
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.paymentTransaction.findMany({
      where: txnWhere,
      include: {
        feeAssignment: { select: { title: true } },
        student: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const fees = feesRaw.map((f) => {
    const amtCents = toMoneyCents(f.amount);
    const paidCents = toMoneyCents(f.paidAmount);
    const balCents = Math.max(0, amtCents - paidCents);
    return {
      id: f.id,
      studentId: f.studentId,
      studentName: f.student.fullName,
      studentCode: f.student.studentProfile?.studentCode ?? null,
      assignedBy: f.assignedBy,
      assignedByName: f.assigner.fullName,
      title: f.title,
      description: f.description,
      amount: amtCents / 100,
      paidAmount: paidCents / 100,
      balanceDue: balCents / 100,
      dueDate: f.dueDate,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
    };
  });

  const transactions = txnsRaw.map((t) => ({
    id: t.id,
    receiptNumber: t.receiptNumber,
    feeAssignmentId: t.feeAssignmentId,
    feeTitle: t.feeAssignment.title,
    studentId: t.studentId,
    studentName: t.student.fullName,
    amount: toMoneyCents(t.amount) / 100,
    status: t.status,
    paymentMethodLabel: t.paymentMethodLabel,
    isSimulated: t.isSimulated,
    failureReason: t.failureReason,
    createdAt: t.createdAt.toISOString(),
  }));

  const totalAssignedCents = fees.reduce((s, f) => s + Math.round(f.amount * 100), 0);
  const totalPaidCents = fees.reduce((s, f) => s + Math.round(f.paidAmount * 100), 0);
  const outstandingCents = Math.max(0, totalAssignedCents - totalPaidCents);

  return {
    summary: {
      totalAssigned: totalAssignedCents / 100,
      totalPaid: totalPaidCents / 100,
      pendingCount: fees.filter((f) => f.status !== "Paid").length,
      outstandingBalance: outstandingCents / 100,
    },
    fees,
    transactions,
  };
}

export async function createFeeAssignment(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = feeCreateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid fee input.");
  }
  const input = parsed.data;
  const student = await prisma.user.findUnique({ where: { id: input.studentId } });
  if (!student || student.role !== "student") {
    throw new AppError("NOT_FOUND", "Target student account not found.");
  }

  const amountDec = centsToDecimal(Math.round(input.amount * 100));
  const created = await prisma.$transaction(async (tx) => {
    const f = await tx.feeAssignment.create({
      data: {
        studentId: input.studentId,
        assignedBy: actor.id,
        title: input.title,
        description: input.description,
        amount: amountDec,
        paidAmount: new Prisma.Decimal("0.00"),
        dueDate: input.dueDate,
        status: "Pending",
      },
      include: {
        student: { select: { fullName: true, studentProfile: { select: { studentCode: true } } } },
        assigner: { select: { fullName: true } },
      },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "FEE_ASSIGNED",
      entity: "fee_assignment",
      entityId: f.id,
      metadata: { studentId: f.studentId, amount: Number(f.amount) },
    });
    return f;
  });

  return {
    id: created.id,
    studentId: created.studentId,
    studentName: created.student.fullName,
    studentCode: created.student.studentProfile?.studentCode ?? null,
    assignedBy: created.assignedBy,
    assignedByName: created.assigner.fullName,
    title: created.title,
    description: created.description,
    amount: Number(created.amount),
    paidAmount: Number(created.paidAmount),
    balanceDue: Number(created.amount),
    dueDate: created.dueDate,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateFeeAssignment(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  feeId: number,
  rawInput: unknown
) {
  const parsed = feeUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid fee update.");
  }
  const input = parsed.data;
  const existing = await prisma.feeAssignment.findUnique({ where: { id: feeId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Fee assignment not found.");
  }
  if (actor.role === "professor" && existing.assignedBy !== actor.id) {
    throw new AppError("FORBIDDEN", "You can only update fee assignments you created.");
  }

  const paidCents = toMoneyCents(existing.paidAmount);
  const newAmountCents =
    input.amount !== undefined ? Math.round(input.amount * 100) : toMoneyCents(existing.amount);

  if (newAmountCents < paidCents) {
    throw new AppError("BAD_USER_INPUT", "New amount cannot be less than the amount already paid.");
  }

  const newStatus: FeeStatus =
    paidCents >= newAmountCents ? "Paid" : paidCents > 0 ? "Partial" : "Pending";

  const updated = await prisma.feeAssignment.update({
    where: { id: feeId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      amount: centsToDecimal(newAmountCents),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      status: newStatus,
    },
    include: {
      student: { select: { fullName: true, studentProfile: { select: { studentCode: true } } } },
      assigner: { select: { fullName: true } },
    },
  });

  return {
    id: updated.id,
    studentId: updated.studentId,
    studentName: updated.student.fullName,
    studentCode: updated.student.studentProfile?.studentCode ?? null,
    assignedBy: updated.assignedBy,
    assignedByName: updated.assigner.fullName,
    title: updated.title,
    description: updated.description,
    amount: newAmountCents / 100,
    paidAmount: paidCents / 100,
    balanceDue: Math.max(0, newAmountCents - paidCents) / 100,
    dueDate: updated.dueDate,
    status: updated.status,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

/**
 * Strictly simulated demo payment gateway with atomic balance validation
 * and idempotency-key deduplication (prevents TOCTOU race conditions).
 */
export async function processDemoPayment(
  prisma: PrismaClient,
  student: AuthenticatedUser,
  feeId: number,
  rawInput: unknown
) {
  const parsed = simulatedPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid payment input.");
  }
  const input = parsed.data;
  const payCents = Math.round(input.amount * 100);

  return prisma.$transaction(
    async (tx) => {
      if (input.idempotencyKey) {
        const dup = await tx.paymentTransaction.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: {
            feeAssignment: {
              include: {
                student: { select: { fullName: true, studentProfile: { select: { studentCode: true } } } },
                assigner: { select: { fullName: true } },
              },
            },
          },
        });
        if (dup) {
          if (dup.studentId !== student.id) {
            throw new AppError("FORBIDDEN", "Invalid idempotency key.");
          }
          const f = dup.feeAssignment;
          return {
            paymentStatus: dup.status,
            message: `Duplicate request prevented: returning existing simulated receipt ${dup.receiptNumber}.`,
            transaction: {
              id: dup.id,
              receiptNumber: dup.receiptNumber,
              feeAssignmentId: dup.feeAssignmentId,
              feeTitle: f.title,
              studentId: dup.studentId,
              studentName: f.student.fullName,
              amount: Number(dup.amount),
              status: dup.status,
              paymentMethodLabel: dup.paymentMethodLabel,
              isSimulated: dup.isSimulated,
              failureReason: dup.failureReason,
              createdAt: dup.createdAt.toISOString(),
            },
            fee: {
              id: f.id,
              studentId: f.studentId,
              studentName: f.student.fullName,
              studentCode: f.student.studentProfile?.studentCode ?? null,
              assignedBy: f.assignedBy,
              assignedByName: f.assigner.fullName,
              title: f.title,
              description: f.description,
              amount: Number(f.amount),
              paidAmount: Number(f.paidAmount),
              balanceDue: Math.max(0, toMoneyCents(f.amount) - toMoneyCents(f.paidAmount)) / 100,
              dueDate: f.dueDate,
              status: f.status,
              createdAt: f.createdAt.toISOString(),
              updatedAt: f.updatedAt.toISOString(),
            },
          };
        }
      }

      // Lock fee row with FOR UPDATE in MySQL to prevent concurrent TOCTOU overpayment
      const lockedRows = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM fee_assignments WHERE id = ${feeId} FOR UPDATE
      `;
      if (lockedRows.length === 0) {
        throw new AppError("NOT_FOUND", "Fee assignment not found.");
      }

      const fee = await tx.feeAssignment.findUnique({
        where: { id: feeId },
        include: {
          student: { select: { fullName: true, studentProfile: { select: { studentCode: true } } } },
          assigner: { select: { fullName: true } },
        },
      });
      if (!fee) {
        throw new AppError("NOT_FOUND", "Fee assignment not found.");
      }
      if (fee.studentId !== student.id) {
        throw new AppError("FORBIDDEN", "You can only pay your own assigned fees.");
      }
      if (fee.status === "Paid") {
        throw new AppError("CONFLICT", "This fee is already fully paid.");
      }

      const amountCents = toMoneyCents(fee.amount);
      const paidCents = toMoneyCents(fee.paidAmount);
      const balanceCents = amountCents - paidCents;

      if (payCents > balanceCents) {
        throw new AppError(
          "BAD_USER_INPUT",
          `Payment amount ($${(payCents / 100).toFixed(2)}) exceeds remaining balance ($${(
            balanceCents / 100
          ).toFixed(2)}).`
        );
      }

      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
      const receiptNumber = `DEMO-RCPT-${stamp}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      if (input.outcome === "failure") {
        const txn = await tx.paymentTransaction.create({
          data: {
            receiptNumber,
            idempotencyKey: input.idempotencyKey ?? null,
            feeAssignmentId: feeId,
            studentId: student.id,
            amount: centsToDecimal(payCents),
            status: "Failed",
            paymentMethodLabel: "Simulated Demo Gateway",
            isSimulated: true,
            failureReason: "Simulated payment failure scenario triggered by user",
          },
        });
        await recordAuditLog(tx, {
          actorUserId: student.id,
          action: "SIMULATED_PAYMENT_FAILED",
          entity: "payment_transaction",
          entityId: txn.id,
          metadata: { feeId, receiptNumber, amount: payCents / 100 },
        });
        return {
          paymentStatus: "Failed" as const,
          message: "Simulated payment failed. No balance was deducted.",
          transaction: {
            id: txn.id,
            receiptNumber: txn.receiptNumber,
            feeAssignmentId: txn.feeAssignmentId,
            feeTitle: fee.title,
            studentId: txn.studentId,
            studentName: fee.student.fullName,
            amount: payCents / 100,
            status: txn.status,
            paymentMethodLabel: txn.paymentMethodLabel,
            isSimulated: txn.isSimulated,
            failureReason: txn.failureReason,
            createdAt: txn.createdAt.toISOString(),
          },
          fee: {
            id: fee.id,
            studentId: fee.studentId,
            studentName: fee.student.fullName,
            studentCode: fee.student.studentProfile?.studentCode ?? null,
            assignedBy: fee.assignedBy,
            assignedByName: fee.assigner.fullName,
            title: fee.title,
            description: fee.description,
            amount: amountCents / 100,
            paidAmount: paidCents / 100,
            balanceDue: balanceCents / 100,
            dueDate: fee.dueDate,
            status: fee.status,
            createdAt: fee.createdAt.toISOString(),
            updatedAt: fee.updatedAt.toISOString(),
          },
        };
      }

      const newPaidCents = paidCents + payCents;
      const newStatus: FeeStatus = newPaidCents >= amountCents ? "Paid" : "Partial";

      const updatedFee = await tx.feeAssignment.update({
        where: { id: feeId },
        data: {
          paidAmount: centsToDecimal(newPaidCents),
          status: newStatus,
        },
      });

      const txn = await tx.paymentTransaction.create({
        data: {
          receiptNumber,
          idempotencyKey: input.idempotencyKey ?? null,
          feeAssignmentId: feeId,
          studentId: student.id,
          amount: centsToDecimal(payCents),
          status: "Success",
          paymentMethodLabel: "Simulated Demo Gateway",
          isSimulated: true,
          failureReason: "",
        },
      });

      await recordAuditLog(tx, {
        actorUserId: student.id,
        action: "SIMULATED_PAYMENT_SUCCEEDED",
        entity: "payment_transaction",
        entityId: txn.id,
        metadata: { feeId, receiptNumber, amount: payCents / 100, newStatus },
      });

      return {
        paymentStatus: "Success" as const,
        message: `Simulated demo payment of $${(payCents / 100).toFixed(2)} completed. Receipt ${receiptNumber} generated.`,
        transaction: {
          id: txn.id,
          receiptNumber: txn.receiptNumber,
          feeAssignmentId: txn.feeAssignmentId,
          feeTitle: fee.title,
          studentId: txn.studentId,
          studentName: fee.student.fullName,
          amount: payCents / 100,
          status: txn.status,
          paymentMethodLabel: txn.paymentMethodLabel,
          isSimulated: txn.isSimulated,
          failureReason: txn.failureReason,
          createdAt: txn.createdAt.toISOString(),
        },
        fee: {
          id: updatedFee.id,
          studentId: updatedFee.studentId,
          studentName: fee.student.fullName,
          studentCode: fee.student.studentProfile?.studentCode ?? null,
          assignedBy: updatedFee.assignedBy,
          assignedByName: fee.assigner.fullName,
          title: updatedFee.title,
          description: updatedFee.description,
          amount: amountCents / 100,
          paidAmount: newPaidCents / 100,
          balanceDue: Math.max(0, amountCents - newPaidCents) / 100,
          dueDate: updatedFee.dueDate,
          status: updatedFee.status,
          createdAt: updatedFee.createdAt.toISOString(),
          updatedAt: updatedFee.updatedAt.toISOString(),
        },
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

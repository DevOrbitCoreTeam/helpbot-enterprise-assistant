import type { Prisma, PrismaClient } from "@prisma/client";

export async function recordAuditLog(
  prisma: PrismaClient | Prisma.TransactionClient,
  entry: {
    actorUserId: number | null;
    action: string;
    entity: string;
    entityId: string | number;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorUserId: entry.actorUserId,
      action: entry.action,
      entity: entry.entity,
      entityId: String(entry.entityId),
      metadata: (entry.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}

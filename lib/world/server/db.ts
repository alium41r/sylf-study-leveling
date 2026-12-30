/** How the World's server code reaches the database: one error shape, and one transaction with one order of locks. */
import "server-only";
import type { Prisma } from "@prisma/client";
import { coordinateExecution } from "@/lib/execution-coordination";
import { prisma } from "@/lib/prisma";

export class WorldError extends Error {
  constructor(public status: number, public code: string, message: string, public detail: Record<string, unknown> = {}) {
    super(message);
  }
}

/** The tables have not been created yet: the world still opens, and keeps work on the device. */
export class WorldUnavailableError extends WorldError {
  constructor(detail: Record<string, unknown> = {}) {
    super(503, "world-unavailable", "Saving is not available yet.", detail);
  }
}

export const isMissingTable = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === "P2021";

/**
 * Everything one scholar does in the World queues here: first the lock every economic change in Sylf takes, then their User
 * row. It is deliberately read committed, not `executionTransaction`: a serializable transaction takes its snapshot while it
 * is still waiting for that lock, and would then not see what the request before it had just written.
 */
export async function withOwner<T>(userId: number, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await coordinateExecution(tx, userId);
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        return work(tx);
      },
      { maxWait: 5000, timeout: 15000 },
    );
  } catch (error) {
    if (isMissingTable(error)) throw new WorldUnavailableError();
    throw error;
  }
}

/**
 * The only code that reads or writes saved islands. Study minutes and level are read from the account and never written:
 * World takes nothing from and gives nothing to XP, Sylph, sessions or quests.
 */
import "server-only";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Bag, WorldDoc, WorldLoad, WorldPlayer } from "../contracts";
import { parseWorldDoc, type WorldVersionInfo } from "../doc";
import { allowance, bill, overBudget } from "../economy";
import { forEachRun } from "../voxel/codec";

const AUTO_VERSION_GAP_MS = 20 * 60_000;
const KEPT_VERSIONS = 12;
/** A removal this large always keeps a copy first. Very small islands are ignored so one block cannot push out history. */
const BIG_REMOVAL = 0.15;
const BIG_REMOVAL_MIN_CELLS = 64;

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

const isMissingTable = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === "P2021";

const playerSelect = { name: true, username: true, level: true, hunterRank: true, totalStudyMinutes: true } as const;

async function readPlayer(db: Prisma.TransactionClient, userId: number): Promise<WorldPlayer> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: playerSelect });
  return { name: user.name || user.username, level: user.level, rank: user.hunterRank, studyMinutes: user.totalStudyMinutes };
}

const allowanceFor = (player: WorldPlayer, echoes: readonly string[]): Bag => allowance({ studyMinutes: player.studyMinutes, level: player.level, echoes });

/** A row that cannot be read is an error, never an empty island: that would invite the client to save over it. */
function stored(data: unknown): WorldDoc {
  const parsed = parseWorldDoc(data);
  if (!parsed) throw new Error("A saved island could not be read");
  return parsed.doc;
}

export async function loadWorld(userId: number): Promise<WorldLoad> {
  const player = await readPlayer(prisma, userId);
  try {
    const island = await prisma.worldIsland.findUnique({ where: { userId }, select: { data: true, revision: true } });
    const doc = island ? stored(island.data) : null;
    return { doc, revision: island?.revision ?? 0, player, allowance: allowanceFor(player, doc?.echoes ?? []) };
  } catch (error) {
    if (isMissingTable(error)) throw new WorldUnavailableError({ player, allowance: allowanceFor(player, []) });
    throw error;
  }
}

/** Where the owner placed cells, as ordered half open index ranges. */
function placedRanges(edits: string): [number, number][] {
  const ranges: [number, number][] = [];
  forEachRun(edits, (start, length, block) => {
    if (block) ranges.push([start, start + length]);
  });
  return ranges;
}

function removesMuch(before: string, after: string): boolean {
  const old = placedRanges(before);
  const next = placedRanges(after);
  let total = 0;
  let kept = 0;
  let j = 0;
  for (const [from, to] of old) {
    total += to - from;
    while (j < next.length && next[j][1] <= from) j++;
    for (let k = j; k < next.length && next[k][0] < to; k++) kept += Math.min(to, next[k][1]) - Math.max(from, next[k][0]);
  }
  return total >= BIG_REMOVAL_MIN_CELLS && total - kept > total * BIG_REMOVAL;
}

/** All writes queue on the owner's row, so two tabs cannot both pass the revision check. */
async function withOwner<T>(userId: number, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      return work(tx);
    });
  } catch (error) {
    if (isMissingTable(error)) throw new WorldUnavailableError();
    throw error;
  }
}

async function keepVersion(tx: Prisma.TransactionClient, islandId: string, revision: number, data: WorldDoc, reason: WorldVersionInfo["reason"]) {
  await tx.worldIslandVersion.create({ data: { islandId, revision, data: data as unknown as Prisma.InputJsonValue, reason } });
  const extra = await tx.worldIslandVersion.findMany({ where: { islandId }, orderBy: { createdAt: "desc" }, skip: KEPT_VERSIONS, select: { id: true } });
  if (extra.length) await tx.worldIslandVersion.deleteMany({ where: { id: { in: extra.map((version) => version.id) } } });
}

const columns = (doc: WorldDoc) => ({ generator: doc.generator, data: doc as unknown as Prisma.InputJsonValue, bytes: Buffer.byteLength(JSON.stringify(doc)) });

const conflict = (doc: WorldDoc | null, revision: number) => new WorldError(409, "revision-conflict", "Your island was saved somewhere else.", { doc, revision });

export async function saveWorld(userId: number, raw: unknown, revision: number): Promise<{ revision: number }> {
  const parsed = parseWorldDoc(raw);
  if (!parsed) throw new WorldError(400, "invalid-doc", "This island could not be read.");
  if (parsed.problems.length) throw new WorldError(400, "invalid-doc", "This island could not be saved as it is.", { problems: parsed.problems });

  return withOwner(userId, async (tx) => {
    const island = await tx.worldIsland.findUnique({ where: { userId }, select: { id: true, revision: true, data: true } });
    const current = island ? stored(island.data) : null;
    // Echoes only ever grow, whichever tab found them.
    const doc: WorldDoc = current ? { ...parsed.doc, echoes: [...new Set([...current.echoes, ...parsed.doc.echoes])] } : parsed.doc;

    // A retry after a lost response changes nothing and gets the same answer.
    if (island && isDeepStrictEqual(current, doc)) return { revision: island.revision };
    if (revision !== (island?.revision ?? 0)) throw conflict(current, island?.revision ?? 0);

    const allow = allowanceFor(await readPlayer(tx, userId), doc.echoes);
    const over = overBudget(allow, bill(doc), current ? bill(current) : undefined);
    if (Object.keys(over).length) throw new WorldError(422, "over-budget", "There are not enough materials for this island.", { missing: over });

    if (!island || !current) {
      const created = await tx.worldIsland.create({ data: { userId, ...columns(doc) }, select: { revision: true } });
      return { revision: created.revision };
    }

    const latestAuto = await tx.worldIslandVersion.findFirst({ where: { islandId: island.id, reason: "auto" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    if (!latestAuto || Date.now() - latestAuto.createdAt.getTime() >= AUTO_VERSION_GAP_MS) await keepVersion(tx, island.id, island.revision, current, "auto");
    else if (removesMuch(current.edits, doc.edits)) await keepVersion(tx, island.id, island.revision, current, "before-removal");

    const updated = await tx.worldIsland.update({ where: { id: island.id }, data: { ...columns(doc), revision: { increment: 1 } }, select: { revision: true } });
    return { revision: updated.revision };
  });
}

export async function listVersions(userId: number): Promise<WorldVersionInfo[]> {
  try {
    const rows = await prisma.worldIslandVersion.findMany({
      where: { island: { userId } },
      orderBy: { createdAt: "desc" },
      take: KEPT_VERSIONS,
      select: { id: true, revision: true, reason: true, createdAt: true },
    });
    return rows.map((row) => ({ id: row.id, revision: row.revision, reason: row.reason as WorldVersionInfo["reason"], createdAt: row.createdAt.toISOString() }));
  } catch (error) {
    if (isMissingTable(error)) throw new WorldUnavailableError();
    throw error;
  }
}

/**
 * Puts an earlier island back: what stands on it, what was cleared and what was being built. Names, look, designs, echoes and
 * guide progress stay as they are now. The kind rule: every kept version passed the materials check when it was saved, so it
 * may come back even if the study total has been reset since. The island being replaced is kept first.
 */
export async function restoreVersion(userId: number, versionId: string, revision: number): Promise<{ revision: number; doc: WorldDoc }> {
  return withOwner(userId, async (tx) => {
    const island = await tx.worldIsland.findUnique({ where: { userId }, select: { id: true, revision: true, data: true } });
    const version = island && (await tx.worldIslandVersion.findFirst({ where: { id: versionId, islandId: island.id }, select: { data: true } }));
    if (!island || !version) throw new WorldError(404, "version-not-found", "That earlier copy is no longer available.");
    const current = stored(island.data);
    const past = stored(version.data);
    const doc = stored({ ...current, edits: past.edits, props: past.props, cleared: past.cleared, projects: past.projects });

    if (isDeepStrictEqual(current, doc)) return { revision: island.revision, doc };
    if (revision !== island.revision) throw conflict(current, island.revision);

    await keepVersion(tx, island.id, island.revision, current, "before-restore");
    const updated = await tx.worldIsland.update({ where: { id: island.id }, data: { ...columns(doc), revision: { increment: 1 } }, select: { revision: true } });
    return { revision: updated.revision, doc };
  });
}

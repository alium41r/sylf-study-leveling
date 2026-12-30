/**
 * Saved islands: loading, saving and earlier copies. Saving never moves Sylph or XP. The World does write both, but only
 * when something is bought or a chapter, side quest or job is paid: that is actions.ts, through world_pay_atomic.
 */
import "server-only";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { WorldDoc, WorldLoad, WorldPlayer } from "../contracts";
import { parseWorldDoc, type WorldVersionInfo } from "../doc";
import { allowance, bill, overBudget } from "../economy";
import { BLOCKS } from "../blocks";
import { BLOCK_SETS, isOwned } from "../market/catalog";
import { BLUEPRINTS } from "../gen/blueprints";
import { forEachRun } from "../voxel/codec";
import { isMissingTable, withOwner, WorldError, WorldUnavailableError } from "./db";
import { blankProgress, holdingsOf, readState, readUser, type Owner } from "./progress";

export { WorldError, WorldUnavailableError };

const AUTO_VERSION_GAP_MS = 20 * 60_000;
const KEPT_VERSIONS = 12;
/** A removal this large always keeps a copy first. Very small islands are ignored so one block cannot push out history. */
const BIG_REMOVAL = 0.15;
const BIG_REMOVAL_MIN_CELLS = 64;

const playerOf = (user: Owner): WorldPlayer => ({ name: user.name || user.username, level: user.level, rank: user.hunterRank, studyMinutes: user.totalStudyMinutes });

/** A row that cannot be read is an error, never an empty island: that would invite the client to save over it. */
function stored(data: unknown): WorldDoc {
  const parsed = parseWorldDoc(data);
  if (!parsed) throw new Error("A saved island could not be read");
  return parsed.doc;
}

export async function readIsland(db: Prisma.TransactionClient, userId: number) {
  const island = await db.worldIsland.findUnique({ where: { userId }, select: { id: true, revision: true, data: true } });
  return island ? { id: island.id, revision: island.revision, doc: stored(island.data) } : null;
}

export async function loadWorld(userId: number): Promise<WorldLoad> {
  const user = await readUser(prisma, userId);
  const player = playerOf(user);
  try {
    // In a transaction because reading progress can mark a job missed.
    return await withOwner(userId, async (tx) => {
      const island = await readIsland(tx, userId);
      const state = await readState(tx, userId, island?.doc ?? null);
      return { doc: island?.doc ?? null, revision: island?.revision ?? 0, player, ...state };
    });
  } catch (error) {
    if (error instanceof WorldUnavailableError || isMissingTable(error)) {
      throw new WorldUnavailableError({ player, allowance: allowance({ level: user.level, echoes: [] }), progress: blankProgress(user) });
    }
    throw error;
  }
}

/**
 * Clothes, objects and designs in `next` that are not the owner's to add. What the saved copy already had may stay: the same
 * object or project by id, the same clothes and pet things by value, the same block in the same place.
 */
function unowned(next: WorldDoc, saved: WorldDoc | null, owned: readonly string[]): string[] {
  const props = new Set(saved?.props.map((prop) => `${prop.id} ${prop.kind}`));
  const projects = new Set(saved?.projects.map((project) => `${project.id} ${project.blueprint}`));
  const wanted: string[] = [];
  for (const slot of ["head", "neck", "back", "glider", "trail"] as const) {
    const worn = next.wear[slot];
    if (worn && worn !== saved?.wear[slot]) wanted.push(worn);
  }
  wanted.push(...next.pet.wear.filter((thing) => !saved?.pet.wear.includes(thing)));
  for (const prop of next.props) if (!props.has(`${prop.id} ${prop.kind}`)) wanted.push(`prop:${prop.kind}`);
  for (const project of next.projects) {
    // A person's own designs are free to place; their objects are checked as they are set down.
    if (!projects.has(`${project.id} ${project.blueprint}`) && BLUEPRINTS.some((design) => design.id === project.blueprint)) wanted.push(`design:${project.blueprint}`);
  }
  return [...new Set([...wanted.filter((sku) => !isOwned(owned, sku)), ...newBlockSets(next.edits, saved?.edits, owned)])];
}

/** The Market's set for each block number that is sold in one. */
const SET_OF: ReadonlyMap<number, string> = new Map(
  Object.entries(BLOCK_SETS).flatMap(([sku, keys]) => keys.map((key) => [BLOCKS.find((entry) => entry?.key === key)!.id, sku] as const)),
);

/** Sets not owned that have a block where the saved island did not have that same block. */
function newBlockSets(next: string, saved: string | undefined, owned: readonly string[]): string[] {
  const before = new Map<number, [number, number][]>();
  if (saved) {
    forEachRun(saved, (start, length, block) => {
      if (!SET_OF.has(block)) return;
      const spans = before.get(block) ?? [];
      const last = spans[spans.length - 1];
      if (last && last[1] === start) last[1] = start + length;
      else spans.push([start, start + length]);
      before.set(block, spans);
    });
  }
  const found = new Set<string>();
  forEachRun(next, (start, length, block) => {
    const sku = SET_OF.get(block);
    if (!sku || owned.includes(sku) || found.has(sku)) return;
    if (!before.get(block)?.some(([from, to]) => from <= start && start + length <= to)) found.add(sku);
  });
  return [...found];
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
    const island = await readIsland(tx, userId);
    const current = island?.doc ?? null;
    // Echoes and deeds only ever grow, whichever tab found them.
    const doc: WorldDoc = current
      ? { ...parsed.doc, echoes: [...new Set([...current.echoes, ...parsed.doc.echoes])], guide: [...new Set([...current.guide, ...parsed.doc.guide])] }
      : parsed.doc;

    // A retry after a lost response changes nothing and gets the same answer.
    if (island && isDeepStrictEqual(current, doc)) return { revision: island.revision };
    if (revision !== (island?.revision ?? 0)) throw conflict(current, island?.revision ?? 0);

    const holdings = await holdingsOf(tx, userId);
    const items = unowned(doc, current, holdings.owned);
    if (items.length) throw new WorldError(422, "not-owned", "Some of this is not yours yet.", { items });

    const allow = allowance({ level: (await readUser(tx, userId)).level, echoes: doc.echoes, bought: holdings.bought });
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

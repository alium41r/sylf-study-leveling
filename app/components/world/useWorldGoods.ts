"use client";

/**
 * What a person has from the Market, for the rest of Sylf. One cached read of GET /api/world/goods, shared by every caller and
 * cleared with the rest of the client cache on sign out. Until an answer arrives, and whenever World's server cannot be
 * reached, everything here reads as "nothing bought", so the timer, themes and sounds behave as they always did.
 */
import { useEffect, useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import { fetchCachedJSON, onClientCacheClear, readCachedJSON, subscribeClientCache } from "@/lib/client-data-cache";
import type { SupplyId, WorldGoods } from "@/lib/world/market/goods";

export const WORLD_GOODS_URL = "/api/world/goods";
/** Dispatched on window after a purchase (or anything else that changes what someone has). */
export const WORLD_GOODS_EVENT = "sylf:world-goods";
/** Dispatched after a candle adds XP to study; detail is { xp }. */
export const CANDLE_ADDED_EVENT = "sylf:candle-added";

const KEPT_MS = 24 * 60 * 60 * 1000;

const NO_STOCK: Readonly<Record<SupplyId, number>> = { "good:streak-shield": 0, "good:warm-tea": 0, "good:day-off": 0, "good:candle": 0 };

/** Anything that is not a goods answer counts as no answer. */
export function parseWorldGoods(raw: unknown): WorldGoods | null {
  const data = raw as Partial<WorldGoods> | null;
  if (!data || !Array.isArray(data.owned)) return null;
  const candle = data.candle && typeof data.candle.endsAt === "string" ? data.candle : null;
  return { owned: data.owned.filter((id) => typeof id === "string"), stock: { ...NO_STOCK, ...data.stock }, candle };
}

/** The last answer held in memory, without asking the server. */
export const cachedWorldGoods = (): WorldGoods | null => parseWorldGoods(readCachedJSON(WORLD_GOODS_URL, { staleMs: KEPT_MS }));

export async function readWorldGoods(forceFresh = false): Promise<WorldGoods | null> {
  try {
    return parseWorldGoods(await fetchCachedJSON(WORLD_GOODS_URL, undefined, { ttlMs: 30_000, staleMs: KEPT_MS, forceFresh }));
  } catch {
    return null;
  }
}

async function post(action: "light-candle" | "collect-candle"): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const response = await apiFetch(WORLD_GOODS_URL, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: response.ok, body: body ?? {} };
}

/** Lights one candle. Answers with a sentence to show when it could not. */
export async function lightCandle(): Promise<string | null> {
  try {
    const { ok, body } = await post("light-candle");
    await readWorldGoods(true);
    if (ok) return null;
    return typeof body.error === "string" ? body.error : "The candle would not light. Try again in a moment.";
  } catch {
    return "The candle would not light. Try again in a moment.";
  }
}

/**
 * Asks for what the burning candle has earned from study that has now settled, and announces it. Does nothing, not even a
 * request, unless a candle is known to be burning. Never throws.
 */
export async function collectCandle(): Promise<number> {
  try {
    if (!cachedWorldGoods()?.candle) return 0;
    const { ok, body } = await post("collect-candle");
    if (!ok) return 0;
    await readWorldGoods(true);
    // What this request paid, if anything: the server never pays the same minutes twice.
    const xp = (body.paid as { xp?: unknown } | undefined)?.xp;
    if (typeof xp !== "number" || xp <= 0) return 0;
    window.dispatchEvent(new CustomEvent(CANDLE_ADDED_EVENT, { detail: { xp } }));
    return xp;
  } catch {
    return 0;
  }
}

export interface WorldGoodsView {
  /** An answer has arrived. */
  ready: boolean;
  goods: WorldGoods | null;
  owns: (id: string) => boolean;
  stock: Readonly<Record<SupplyId, number>>;
  candle: WorldGoods["candle"];
}

/** Who is signed in, or null, including where there is no sign-in around at all. */
function useUserId(): number | null {
  try {
    return useAuth().user?.id ?? null;
  } catch {
    return null;
  }
}

export function useWorldGoods(): WorldGoodsView {
  const userId = useUserId();
  // A known answer is there from the first frame, so nothing owned flashes as locked.
  const [held, setHeld] = useState<{ userId: number; goods: WorldGoods } | null>(() => {
    const goods = userId === null ? null : cachedWorldGoods();
    return goods && userId !== null ? { userId, goods } : null;
  });

  useEffect(() => {
    if (userId === null) return;
    let live = true;
    const take = (raw: unknown) => {
      const goods = parseWorldGoods(raw);
      if (live && goods) setHeld({ userId, goods });
    };
    const load = (fresh: boolean) => void readWorldGoods(fresh).then(take);
    const unsubscribe = subscribeClientCache(WORLD_GOODS_URL, take);
    const forget = onClientCacheClear(() => setHeld(null));
    const changed = () => load(true);
    const focused = () => load(false);
    load(false);
    window.addEventListener(WORLD_GOODS_EVENT, changed);
    window.addEventListener("focus", focused);
    return () => {
      live = false;
      unsubscribe();
      forget();
      window.removeEventListener(WORLD_GOODS_EVENT, changed);
      window.removeEventListener("focus", focused);
    };
  }, [userId]);

  const goods = held && held.userId === userId ? held.goods : null;
  return {
    ready: goods !== null,
    goods,
    owns: (id) => goods?.owned.includes(id) ?? false,
    stock: goods?.stock ?? NO_STOCK,
    candle: goods?.candle ?? null,
  };
}

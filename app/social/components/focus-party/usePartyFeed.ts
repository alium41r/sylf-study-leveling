"use client";

// ============================================================================
// usePartyFeed — the Squad Feed
// ============================================================================
// Derives a short, human activity log ("Sara dropped in", "Ari paused") by
// diffing successive party/session snapshots. Working from snapshots rather
// than realtime events means the feed behaves the same whether updates arrive
// through Supabase Realtime or the polling fallback. The first snapshot after
// mounting only establishes a baseline, so opening the lobby never replays
// history as if it had just happened.
// ============================================================================

import { useEffect, useRef, useState } from "react";
import type { FocusPartyStateView, FocusSessionView, FocusTimerState } from "@/lib/focus-party-types";
import { CAMPFIRE_TIERS, formatShortDuration, getCampfireProgress } from "./focus-party-utils";

export type PartyFeedKind =
  | "joined"
  | "left-party"
  | "dropped-in"
  | "focusing"
  | "paused"
  | "resumed"
  | "left-focus"
  | "campfire";

export interface PartyFeedItem {
  id: string;
  kind: PartyFeedKind;
  userId: number | null;
  /** Display name of the member the item is about (or the tier for campfire). */
  actor: string;
  text: string;
  at: number;
  isSelf: boolean;
}

interface Snapshot {
  members: Map<number, string>;
  states: Map<number, { state: FocusTimerState; liveSeconds: number }>;
  campfireLevel: number;
}

const MAX_ITEMS = 14;

function takeSnapshot(
  party: FocusPartyStateView | null,
  session: FocusSessionView | null,
  collectiveSeconds: number
): Snapshot {
  const members = new Map<number, string>();
  for (const m of party?.members ?? []) members.set(m.userId, m.name || m.username);
  const states = new Map<number, { state: FocusTimerState; liveSeconds: number }>();
  for (const m of session?.members ?? []) {
    states.set(m.userId, { state: m.timerState, liveSeconds: m.liveSeconds ?? m.accumulatedSeconds ?? 0 });
  }
  return { members, states, campfireLevel: session ? getCampfireProgress(collectiveSeconds).level : 0 };
}

export type PartySnapshot = Snapshot;
export { takeSnapshot as takePartySnapshot };

export function diffPartySnapshots(
  prev: Snapshot,
  next: Snapshot,
  currentUserId: number | null,
  now: number
): PartyFeedItem[] {
  const items: PartyFeedItem[] = [];
  const nameOf = (userId: number) => next.members.get(userId) ?? prev.members.get(userId) ?? "A squadmate";
  const push = (kind: PartyFeedKind, userId: number | null, actor: string, text: string) => {
    items.push({
      id: `${now}-${kind}-${userId ?? "party"}-${items.length}`,
      kind,
      userId,
      actor,
      text,
      at: now,
      isSelf: userId !== null && userId === currentUserId,
    });
  };

  for (const [userId, name] of next.members) {
    if (!prev.members.has(userId)) push("joined", userId, name, "joined the party");
  }
  for (const [userId, name] of prev.members) {
    if (!next.members.has(userId)) push("left-party", userId, name, "left the party");
  }

  for (const [userId, now_] of next.states) {
    const before = prev.states.get(userId);
    const name = nameOf(userId);
    if (!before || before.state === "LEFT") {
      if (now_.state === "FOCUSING") push("focusing", userId, name, "dropped in and started focusing");
      else if (now_.state !== "LEFT") push("dropped-in", userId, name, "dropped into the focus room");
      continue;
    }
    if (before.state === now_.state) continue;
    if (now_.state === "FOCUSING") {
      push(before.state === "PAUSED" ? "resumed" : "focusing", userId, name, before.state === "PAUSED" ? "is back in focus" : "started focusing");
    } else if (now_.state === "PAUSED") {
      push("paused", userId, name, "took a breather");
    } else if (now_.state === "LEFT") {
      push("left-focus", userId, name, `left focus · ${formatShortDuration(now_.liveSeconds)} banked`);
    }
  }

  if (next.campfireLevel > prev.campfireLevel && next.campfireLevel > 1) {
    const label = CAMPFIRE_TIERS[next.campfireLevel]?.label ?? "Campfire";
    push("campfire", null, "The campfire", `grew to ${label}`);
  }
  return items;
}

/**
 * Squad feed for the current party. Items are newest first; the room shows
 * the newest as transient toasts and the lobby lists them.
 */
export function usePartyFeed(
  party: FocusPartyStateView | null,
  session: FocusSessionView | null,
  collectiveSeconds: number,
  currentUserId: number | null
): PartyFeedItem[] {
  const [items, setItems] = useState<PartyFeedItem[]>([]);
  const prevRef = useRef<Snapshot | null>(null);
  const partyIdRef = useRef<number | null>(null);

  const partyId = party?.party?.id ?? null;
  const next = takeSnapshot(party, session, collectiveSeconds);
  // A stable signature keeps the effect from running on every 1 Hz tick when
  // nothing but live seconds changed.
  const signature = [
    partyId,
    [...next.members.keys()].sort().join(","),
    [...next.states.entries()].map(([id, s]) => `${id}:${s.state}`).sort().join(","),
    next.campfireLevel,
  ].join("|");

  const latestRef = useRef(next);
  useEffect(() => {
    latestRef.current = next;
  });

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const snapshot = latestRef.current;
      if (partyIdRef.current !== partyId) {
        partyIdRef.current = partyId;
        prevRef.current = snapshot;
        setItems([]);
        return;
      }
      const prev = prevRef.current;
      prevRef.current = snapshot;
      if (!prev || partyId === null) return;
      const now = Date.now();
      const batch = diffPartySnapshots(prev, snapshot, currentUserId, now);
      if (batch.length > 0) {
        setItems((current) => [...batch.reverse(), ...current].slice(0, MAX_ITEMS));
      }
    });
    return () => {
      cancelled = true;
    };
    // The signature captures every input the diff reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, currentUserId]);

  return items;
}

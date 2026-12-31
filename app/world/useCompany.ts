"use client";

/** Friends in the world: who they are comes from the server, where they are from Realtime, both ways through the engine. */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-transport";
import { attachRealtimeAuth, isRealtimeConfigured } from "@/lib/supabase-browser";
import { createCompanyLink, type CompanyLink, type CompanyLinkOptions } from "@/lib/world/company/link";
import type { CompanyState, CompanyStatus } from "@/lib/world/company/types";
import type { WorldEngine } from "@/lib/world/contracts";

const SEND_MS = 125;
const FRIENDS_MS = 5 * 60_000;

type Company = Pick<CompanyLinkOptions, "me" | "friends">;

const studying = (state: CompanyState | null): boolean => !!state?.study && !state.study.paused;

export function useCompany(engine: WorldEngine | null, userId: number, ready: boolean): CompanyStatus {
  const [status, setStatus] = useState<CompanyStatus>("off");

  useEffect(() => {
    if (!engine || !ready) return;
    let gone = false;
    let company: Company | null = null;
    let key = "";
    let loadedAt = -Infinity;
    let link: CompanyLink | null = null;
    let sender: ReturnType<typeof setInterval> | null = null;
    let refresher: ReturnType<typeof setInterval> | null = null;
    /** What was last given to the link, to tell what has changed since. */
    let told: CompanyState | null = null;
    let toldRest = "";
    let walking = false;
    let waves = engine.getState().waves;

    const tick = () => {
      const state = engine.presence();
      if (!link || !state) return;
      link.move(state.move);
      const rest = JSON.stringify({ ...state, move: null });
      const moving = state.move.speed > 0.05;
      // Friends who arrive later read where someone stopped, so stopping and being moved both count as news.
      const settled = !moving && (walking || !told || Math.hypot(state.move.x - told.move.x, state.move.z - told.move.z) > 0.5);
      if (rest !== toldRest || settled) {
        link.state(state);
        told = state;
        toldRest = rest;
      }
      walking = moving;
      const count = engine.getState().waves;
      if (count > waves) link.wave();
      waves = count;
    };

    const close = () => {
      if (!link) return;
      link.dispose();
      link = null;
      engine.setCompany([]);
      setStatus("off");
    };

    const open = () => {
      if (link || !company) return;
      // Nobody to meet, so no connection is made.
      if (company.friends.length === 0) return setStatus(isRealtimeConfigured() ? "connected" : "off");
      told = null;
      toldRest = "";
      walking = false;
      waves = engine.getState().waves;
      link = createCompanyLink({
        ...company,
        connect: attachRealtimeAuth,
        on: {
          company: (list) => engine.setCompany(list),
          move: (id, move) => engine.moveCompanion(id, move),
          wave: (id) => engine.waveCompanion(id),
          status: setStatus,
        },
      });
      tick();
    };

    const load = async () => {
      loadedAt = Date.now();
      try {
        const response = await apiFetch("/api/world/company", { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as Company;
        if (gone || next.me.id !== userId) return;
        // The order changes as people come and go; only who is on the list is worth reconnecting for.
        const nextKey = JSON.stringify([next.me.share, next.friends.map((friend) => `${friend.id}:${friend.name}`).sort()]);
        if (nextKey !== key) {
          key = nextKey;
          company = next;
          close();
          if (!document.hidden) open();
        }
      } catch {
        // Offline or a bad answer: keep what there is and ask again later.
      }
    };

    const stop = () => {
      if (sender) clearInterval(sender);
      if (refresher) clearInterval(refresher);
      sender = refresher = null;
    };

    const onVisibility = () => {
      stop();
      if (document.hidden) {
        // A hidden tab does no work. It stays reachable only while friends have a study clock to watch.
        tick();
        if (!studying(engine.presence())) close();
        return;
      }
      if (Date.now() - loadedAt >= FRIENDS_MS) void load();
      open();
      tick();
      sender = setInterval(tick, SEND_MS);
      refresher = setInterval(() => void load(), FRIENDS_MS);
    };

    document.addEventListener("visibilitychange", onVisibility);
    if (!document.hidden) onVisibility();

    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
      close();
      engine.setCompany([]);
    };
  }, [engine, userId, ready]);

  return status;
}

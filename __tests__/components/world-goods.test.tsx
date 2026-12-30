/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CandleControl } from "@/app/components/world/CandleControl";
import DayInspectionPanel from "@/app/calendar/components/DayInspectionPanel";
import { DeskPet } from "@/app/components/world/DeskPet";
import { collectCandle, parseWorldGoods, useWorldGoods, WORLD_GOODS_URL } from "@/app/components/world/useWorldGoods";
import { WorldLock } from "@/app/components/world/WorldLock";
import { WorldSoundList } from "@/app/focus/components/tools/WorldSoundList";
import { clearClientCache, seedClientCache } from "@/lib/client-data-cache";
import { worldSoundPlayer } from "@/lib/acoustics/world-sound-player";
import { loopingNoise } from "@/lib/acoustics/world-sounds";
import { framePosition, parseDeskPetSheet } from "@/lib/world/desk-pet";
import { MARKET_THEMES } from "@/lib/aloft/market-themes";
import { createAppearanceStore } from "@/lib/aloft/store";
import { resolvePalette } from "@/lib/aloft/palette";
import type { WorldGoods } from "@/lib/world/market/goods";

vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 1 } }) }));

const nothing: WorldGoods = {
  owned: [],
  stock: { "good:streak-shield": 0, "good:warm-tea": 0, "good:day-off": 0, "good:candle": 0 },
  candle: null,
};
const answer = (goods: unknown, status = 200) => new Response(JSON.stringify(goods), { status });
const serve = (goods: unknown, status = 200) => {
  const fetched = vi.fn(async () => answer(goods, status));
  vi.stubGlobal("fetch", fetched);
  return fetched;
};

afterEach(() => {
  cleanup();
  worldSoundPlayer.stop();
  clearClientCache();
  vi.unstubAllGlobals();
});

describe("what a person has from the Market", () => {
  function Probe() {
    const { ready, owns } = useWorldGoods();
    return <p>{`${ready} ${owns("good:sounds")}`}</p>;
  }

  it("reads as nothing bought when World cannot be reached", async () => {
    const fetched = serve({ error: "down" }, 500);
    render(<Probe />);
    await waitFor(() => expect(fetched).toHaveBeenCalled());
    expect(screen.getByText("false false")).toBeDefined();
    expect(parseWorldGoods({})).toBeNull();
  });

  it("reads again after a purchase and forgets on sign out", async () => {
    serve(nothing);
    render(<Probe />);
    await screen.findByText("true false");
    serve({ ...nothing, owned: ["good:sounds"] });
    await act(async () => void window.dispatchEvent(new Event("sylf:world-goods")));
    await screen.findByText("true true");
    act(() => clearClientCache());
    expect(screen.getByText("false false")).toBeDefined();
  });

  it("says where a locked thing is sold, with its price", () => {
    render(<WorldLock sku="good:sounds" />);
    expect(screen.getByText(/In the Market\. 3,000 Sylph/)).toBeDefined();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/world?open=market&item=good%3Asounds");
  });
});

describe("the candle", () => {
  const litAt = "2026-12-31T10:00:00.000Z";
  const burning = (minutes: number) => ({ ...nothing, candle: { litAt, endsAt: new Date(Date.now() + 3600_000).toISOString(), minutes } });

  it("shows nothing to someone with none, and asks nothing after a session", async () => {
    const fetched = serve(nothing);
    seedClientCache(WORLD_GOODS_URL, nothing);
    const { container } = render(<CandleControl />);
    await act(async () => {});
    expect(container.textContent).toBe("");
    fetched.mockClear();
    expect(await collectCandle()).toBe(0);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("lights one", async () => {
    const fetched = serve({ ...nothing, stock: { ...nothing.stock, "good:candle": 2 } });
    render(<CandleControl />);
    fireEvent.click(await screen.findByRole("button", { name: "Light a candle (2 left)" }));
    await waitFor(() =>
      expect(fetched).toHaveBeenCalledWith(WORLD_GOODS_URL, expect.objectContaining({ method: "POST", body: '{"action":"light-candle"}' }))
    );
  });

  it("collects what settled study earned and says how much", async () => {
    seedClientCache(WORLD_GOODS_URL, burning(10));
    serve({ ...burning(35), paid: { xp: 125 } });
    const heard = vi.fn();
    window.addEventListener("sylf:candle-added", heard);
    expect(await collectCandle()).toBe(125);
    expect(heard).toHaveBeenCalled();
    window.removeEventListener("sylf:candle-added", heard);
  });

  it("stays quiet when the server is down", async () => {
    seedClientCache(WORLD_GOODS_URL, burning(10));
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    await expect(collectCandle()).resolves.toBe(0);
  });
});

describe("the desk companion", () => {
  const clip = (from: number, count: number) => ({ from, count, fps: 4, loop: true });
  const sheet = { cell: 192, columns: 8, clips: { sleep: clip(0, 8), wake: clip(8, 6), idle: clip(14, 8), hop: clip(22, 8) } };

  it("finds frames in the sheet and refuses a broken one", () => {
    expect(framePosition(sheet, 9, 96)).toBe("-96px -96px");
    expect(parseDeskPetSheet({ cell: 192 })).toBeNull();
  });

  it("sleeps during focus, and only for an owner", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => answer(url.endsWith("dragon.json") ? sheet : { ...nothing, owned: ["good:desk-pet"] }))
    );
    render(<DeskPet mood="focus" />);
    expect(await screen.findByRole("img", { name: "Your companion is asleep" })).toHaveAttribute("data-clip", "sleep");
  });
});

describe("World sounds", () => {
  it("loop without a step at the seam", () => {
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const kind of ["brown", "pink"] as const) {
      const noise = loopingNoise(kind, 20000, 2000, random);
      let widest = 0;
      for (let i = 1; i < noise.length; i++) widest = Math.max(widest, Math.abs(noise[i] - noise[i - 1]));
      expect(Math.abs(noise[0] - noise[noise.length - 1])).toBeLessThanOrEqual(widest);
    }
  });

  it("offers one short try to someone who does not own them", async () => {
    serve(nothing);
    const node = (): unknown =>
      new Proxy({}, { get: (_t, key) => (key === "connect" || key === "start" || key === "stop" ? () => {} : param()) });
    const param = () => ({
      value: 0,
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
      setTargetAtTime() {},
      cancelScheduledValues() {},
    });
    class FakeAudio {
      sampleRate = 8000;
      currentTime = 0;
      destination = {};
      createGain = node;
      createBiquadFilter = node;
      createDynamicsCompressor = node;
      createStereoPanner = node;
      createBufferSource = node;
      createOscillator = node;
      createBuffer = (_channels: number, length: number) => ({ duration: length / 8000, getChannelData: () => new Float32Array(length) });
      resume = async () => {};
      close = async () => {};
    }
    vi.stubGlobal("AudioContext", FakeAudio);
    const onStart = vi.fn();
    render(<WorldSoundList onStart={onStart} />);
    fireEvent.click(screen.getByRole("button", { name: "Try Library hearth for 15 seconds" }));
    expect(onStart).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pause Library hearth" }));
    expect(screen.getByRole("button", { name: "Try Library hearth for 15 seconds" })).toBeDisabled();
    for (const id of ["Rain on the glade", "Night crickets", "The falls"]) {
      fireEvent.click(screen.getByRole("button", { name: `Try ${id} for 15 seconds` }));
      expect(screen.getByRole("button", { name: `Pause ${id}` })).toBeDefined();
    }
    expect(screen.getByRole("link")).toBeDefined();
  });
});

describe("a day off on the calendar", () => {
  const day = { date: "2026-12-31", totalSeconds: 0, totalMinutes: 0, dailyGoalMinutes: 60, isRestDay: false, sessions: [], quests: [], subjectBreakdown: [], milestones: [] };
  const used = { dateKey: day.date, isFloatingRest: false, isFixedRest: false, weekKey: "2026-W53", weekUsage: 1, weekQuota: 1, canAdd: false };
  const show = (status: object) =>
    render(<DayInspectionPanel dayData={day as never} floatingRestStatus={status as never} onClose={() => {}} />);

  it("says it uses one when the week's rest day is taken", () => {
    show({ ...used, passes: 2 });
    expect(screen.getByRole("button", { name: "Rest This Day (Uses One Day Off)" })).toBeEnabled();
  });

  it("stays as before with none", () => {
    show(used);
    expect(screen.getByRole("button", { name: "Weekly Rest Day Limit Reached" })).toBeDisabled();
  });
});

describe("Market themes", () => {
  it("keep their own accent with readable text, day and night", () => {
    for (const theme of MARKET_THEMES) {
      for (const groundHex of [theme.axes.groundDay, theme.axes.groundNight]) {
        const { report } = resolvePalette({ groundHex, accentHex: theme.axes.accentHex, presence: theme.axes.presence });
        expect([theme.name, report.accentAdjusted, report.surfacesCompressed]).toEqual([theme.name, false, false]);
        expect(Math.min(report.ratios.ink, report.ratios.inkSoft, report.ratios.accentInk, report.ratios.onFill)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("are kept as a saved theme once, and worn", () => {
    const store = createAppearanceStore();
    expect(store.adopt(MARKET_THEMES[0])).toBe(true);
    store.selectTheme("voxel");
    store.adopt(MARKET_THEMES[0]);
    expect(store.getSnapshot().preference.saved.map((theme) => theme.id)).toEqual(["market-lantern-night"]);
    expect(store.getSnapshot().preference.themeId).toBe("market-lantern-night");
  });
});

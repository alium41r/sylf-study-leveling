/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";

const navMocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    const error = new Error(`NEXT_REDIRECT:${url}`);
    (error as Error & { digest?: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw error;
  }),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: navMocks.redirect,
  useRouter: () => ({ push: navMocks.push, replace: navMocks.replace }),
  usePathname: () => "/planner",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: 12,
    username: "sung_jinwoo",
    hunterRank: "RANK E",
    level: 5,
    sylph: 500,
    timezone: "UTC",
    characterConfig: { outfit: "none", pedestal: "pedestal_cyber" },
  } as Record<string, unknown> | null,
  isLoading: false,
  refreshStats: vi.fn(async () => {}),
  mutateUser: vi.fn(),
  seedUser: vi.fn(),
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => authState,
}));

vi.mock("@/app/components/companion/OwnCompanionPreview", () => ({
  OwnCompanionPreview: () => <div data-testid="own-companion-preview" />,
}));

vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => <button type="button">Immersive</button>,
}));

import StudioPage from "@/app/studio/page";
import NotebookRecognition from "@/app/calendar/components/NotebookRecognition";
import {
  resolveVisibleCalendarMonths,
  useCalendarWorkspace,
} from "@/app/calendar/components/useCalendarWorkspace";
import { monthDates } from "@/lib/calendar/dates";
import { useFocusBackground } from "@/app/focus/hooks/useFocusBackground";
import * as FocusBackgroundClientModule from "@/lib/focus-background-client";
import * as FocusBackgroundPreferenceModule from "@/lib/focus-background-preference";
import StudentPlannerScreen from "@/app/components/planner/student/StudentPlannerScreen";
import { ShopScreen } from "@/app/shop/components/ShopScreen";
import { AiPlannerModal } from "@/app/components/AiPlannerModal";
import { useDashboardData } from "@/app/hooks/useDashboardData";
import GoalsScreen from "@/app/goals/components/GoalsScreen";
import { clearClientCache } from "@/lib/client-data-cache";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearClientCache();
  localStorage.clear();
  sessionStorage.clear();
  authState.user = {
    id: 12,
    username: "sung_jinwoo",
    hunterRank: "RANK E",
    level: 5,
    sylph: 500,
    timezone: "UTC",
    characterConfig: { outfit: "none", pedestal: "pedestal_cyber" },
  };
  authState.isLoading = false;
  global.fetch = vi.fn(async () =>
    new Response(JSON.stringify({}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })
  ) as unknown as typeof fetch;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Phase 6 Bug Fixes", () => {
  describe("1. /studio redirect", () => {
    it("redirects /studio to the Studio in the System Hub via Next.js server redirect", () => {
      expect(() => StudioPage()).toThrow("NEXT_REDIRECT:/settings/studio");
      expect(navMocks.redirect).toHaveBeenCalledWith("/settings/studio");
    });
  });

  describe("2. SSR-safe hydration", () => {
    it("NotebookRecognition defers localStorage draft read until after hydration", async () => {
      vi.spyOn(global, "fetch").mockImplementation(async (input) => {
        if (String(input).includes("/api/calendar/notebooks")) {
          return new Response(JSON.stringify({ recognitions: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      });

      const noteId = "11111111-1111-4111-8111-111111111111";
      const storageKey = `sylf_calendar_recognition_draft:12:${noteId}`;
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          id: "22222222-2222-4222-8222-222222222222",
          revision: 0,
          noteId,
          strokeIds: ["33333333-3333-4333-8333-333333333333"],
          sourceHash: "a".repeat(64),
          text: "Recovered handwriting draft",
          engine: "trocr-small-en-2432e24-q8",
        })
      );

      const fakeJob = {
        record: {
          id: noteId,
          owner: 12,
          revision: 1,
          exists: true,
          data: {
            document: {
              version: 1,
              text: "",
              ink: { strokes: [], pageHeight: 600 },
            },
          },
        },
        pending: false,
        flush: vi.fn(async () => {}),
      } as unknown as React.ComponentProps<typeof NotebookRecognition>["job"];

      const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
      const ssrHtml = renderToString(
        <NotebookRecognition
          job={fakeJob}
          selected={[]}
          onSelect={vi.fn()}
          onAppend={vi.fn()}
          onRecoveryRiskChange={vi.fn()}
        />
      );
      // Initial SSR/hydration pass must not read localStorage synchronously
      expect(getItemSpy).not.toHaveBeenCalledWith(storageKey);

      const container = document.createElement("div");
      container.innerHTML = ssrHtml;
      document.body.appendChild(container);

      const onRecoverableError = vi.fn();
      let root: ReturnType<typeof hydrateRoot> | undefined;
      await act(async () => {
        root = hydrateRoot(
          container,
          <NotebookRecognition
            job={fakeJob}
            selected={[]}
            onSelect={vi.fn()}
            onAppend={vi.fn()}
            onRecoveryRiskChange={vi.fn()}
          />,
          { onRecoverableError }
        );
      });

      expect(onRecoverableError).not.toHaveBeenCalled();

      // Opening the recognition panel shows the draft hydrated from localStorage post-mount
      fireEvent.click(screen.getByRole("button", { name: /Handwriting to text/i }));
      await waitFor(() => {
        expect(screen.getByLabelText("Recognized text")).toHaveValue(
          "Recovered handwriting draft"
        );
      });

      await act(async () => {
        (root as ReturnType<typeof hydrateRoot> | undefined)?.unmount();
      });
      container.remove();
    });

    it("useDashboardData and GoalsScreen hydrate without Date mismatch", async () => {
      function DashboardProbe() {
        const data = useDashboardData();
        return <span data-testid="days">{data.activeWeeklyQuest.daysRemaining}</span>;
      }

      const dashHtml = renderToString(<DashboardProbe />);
      const dashContainer = document.createElement("div");
      dashContainer.innerHTML = dashHtml;
      document.body.appendChild(dashContainer);
      const onDashRecoverable = vi.fn();
      let dashRoot: ReturnType<typeof hydrateRoot> | undefined;
      await act(async () => {
        dashRoot = hydrateRoot(dashContainer, <DashboardProbe />, {
          onRecoverableError: onDashRecoverable,
        });
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(onDashRecoverable).not.toHaveBeenCalled();
      await act(async () => {
        (dashRoot as ReturnType<typeof hydrateRoot> | undefined)?.unmount();
      });
      dashContainer.remove();

      const goalsHtml = renderToString(<GoalsScreen />);
      const goalsContainer = document.createElement("div");
      goalsContainer.innerHTML = goalsHtml;
      document.body.appendChild(goalsContainer);
      const onGoalsRecoverable = vi.fn();
      let goalsRoot: ReturnType<typeof hydrateRoot> | undefined;
      await act(async () => {
        goalsRoot = hydrateRoot(goalsContainer, <GoalsScreen />, {
          onRecoverableError: onGoalsRecoverable,
        });
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(onGoalsRecoverable).not.toHaveBeenCalled();
      await act(async () => {
        (goalsRoot as ReturnType<typeof hydrateRoot> | undefined)?.unmount();
      });
      goalsContainer.remove();
    });
  });

  describe("3. useFocusBackground parallel mount + catalog caching", () => {
    it("starts catalog, custom backdrops, and server preference concurrently and caches catalog", async () => {
      const catalogDef =
        deferred<FocusBackgroundClientModule.FocusBackgroundCatalog>();
      const prefDef =
        deferred<FocusBackgroundPreferenceModule.ServerFocusBackgroundPreference>();
      const customDef = deferred<Response>();

      const catalogSpy = vi
        .spyOn(FocusBackgroundClientModule, "fetchFocusBackgroundCatalog")
        .mockImplementation(() => catalogDef.promise);
      const prefSpy = vi
        .spyOn(FocusBackgroundPreferenceModule, "fetchServerPreference")
        .mockImplementation(() => prefDef.promise);
      let customCalls = 0;
      const fetchSpy = vi
        .spyOn(global, "fetch")
        .mockImplementation((input) => {
          const url = String(input);
          if (url.includes("/api/user/focus-backgrounds")) {
            customCalls += 1;
            if (customCalls === 1) return customDef.promise;
            return Promise.resolve(
              new Response(
                JSON.stringify({ backgrounds: [], quota: { used: 0, max: 5 } }),
                { status: 200, headers: { "Content-Type": "application/json" } }
              )
            );
          }
          return Promise.resolve(
            new Response(JSON.stringify({}), { status: 200 })
          );
        });

      const first = renderHook(() => useFocusBackground());

      // All 3 mount requests must initiate immediately in parallel before any resolves
      await waitFor(() => {
        expect(catalogSpy).toHaveBeenCalledTimes(1);
        expect(prefSpy).toHaveBeenCalledTimes(1);
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/user/focus-backgrounds",
          expect.objectContaining({ method: "GET" })
        );
      });

      await act(async () => {
        catalogDef.resolve({
          categories: [
            FocusBackgroundClientModule.SYNTHETIC_CLASSIC_CATEGORY,
            {
              id: 2,
              slug: "anime",
              name: "Anime",
              layoutKey: "anime",
              sortOrder: 1,
              isActive: true,
              backgrounds: [],
            },
          ],
        });
        prefDef.resolve({
          initialized: true,
          version: 1,
          source: "classic",
          categorySlug: "classic-sylf",
          backgroundId: null,
          isClassic: true,
          customBackground: null,
        });
        customDef.resolve(
          new Response(
            JSON.stringify({ backgrounds: [], quota: { used: 0, max: 5 } }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      });

      await waitFor(() => expect(first.result.current.isLoadingCatalog).toBe(false));
      first.unmount();

      // Second mount within cache TTL reuses cached catalog without refetching
      const second = renderHook(() => useFocusBackground());
      await waitFor(() => expect(second.result.current.isLoadingCatalog).toBe(false));
      expect(catalogSpy).toHaveBeenCalledTimes(1);
      second.unmount();
    });
  });

  describe("4. /planner single capabilities + workspace mount fetch", () => {
    it("waits for AuthProvider resolution and fires capabilities + workspace only once on mount", async () => {
      authState.user = null;
      authState.isLoading = true;

      const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/planner/capabilities")) {
          return new Response(
            JSON.stringify({
              timezone: "UTC",
              today: "2026-12-03",
              restDays: [],
              subjects: [],
              studentWorkspace: { enabled: true },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/planner/workspace")) {
          return new Response(
            JSON.stringify({
              plans: [],
              next: null,
              readiness: {
                enabled: true,
                ready: true,
                reason: null,
                profile: "student-preview-v3",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      });

      const { rerender } = render(<StudentPlannerScreen />);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Simulate AuthProvider finishing /api/user/stats
      authState.user = { id: 12, username: "sung_jinwoo", timezone: "UTC" };
      authState.isLoading = false;
      rerender(<StudentPlannerScreen />);

      await screen.findByLabelText("Plan name");

      const capabilityCalls = fetchSpy.mock.calls.filter(([input]) =>
        String(input).includes("/api/planner/capabilities")
      );
      const workspaceCalls = fetchSpy.mock.calls.filter(([input]) =>
        String(input).includes("/api/planner/workspace")
      );
      expect(capabilityCalls).toHaveLength(1);
      expect(workspaceCalls).toHaveLength(1);
    });
  });

  describe("5. /calendar deduped month fetch", () => {
    it("resolves only the active month for month grids and both months for cross-month weeks", () => {
      // December 2026 month grid spans 2026-11-29 .. 2027-01-02 (3 calendar months)
      expect(resolveVisibleCalendarMonths(monthDates("2026-12-03"))).toEqual([
        "2026-12",
      ]);
      // Cross-month 7-day week fetches the two visible months
      expect(
        resolveVisibleCalendarMonths([
          "2026-11-29",
          "2026-11-30",
          "2026-12-01",
          "2026-12-02",
          "2026-12-03",
          "2026-12-04",
          "2026-12-05",
        ])
      ).toEqual(["2026-11", "2026-12"]);
    });

    it("fetches GET /api/calendar/month once on mount and dedupes remounts via fetchCachedJSON", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/calendar/month")) {
          return new Response(
            JSON.stringify({
              year: 2026,
              month: 11,
              days: [],
              milestones: [],
              floatingRestDays: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({ events: [], notes: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      });

      const decDates = monthDates("2026-12-03");
      const first = renderHook(() => useCalendarWorkspace(12, decDates));

      await waitFor(() => expect(first.result.current.loading).toBe(false));

      const monthCalls = fetchSpy.mock.calls.filter(([input]) =>
        String(input).includes("/api/calendar/month")
      );
      expect(monthCalls).toHaveLength(1);
      expect(String(monthCalls[0][0])).toContain("year=2026&month=11");
      first.unmount();

      // Remounting within TTL hits the SWR cache with zero extra month fetches
      const second = renderHook(() => useCalendarWorkspace(12, decDates));
      await waitFor(() => expect(second.result.current.loading).toBe(false));
      const totalMonthCalls = fetchSpy.mock.calls.filter(([input]) =>
        String(input).includes("/api/calendar/month")
      );
      expect(totalMonthCalls).toHaveLength(1);
      second.unmount();
    });
  });

  describe("6. ShopScreen theme-adaptive rarity badges & AiPlannerModal overlay", () => {
    it("renders Light/Dark/Custom adaptive rarity & lock badges without dark-only classes", async () => {
      const items = (["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"] as const).map(
        (rarity, idx) => ({
          id: idx + 1,
          sku: `form_${rarity.toLowerCase()}`,
          name: `${rarity} Armor`,
          description: "Theme-adaptive test item",
          category: "HUNTER_FORM",
          slot: "NONE",
          rarity,
          rankRequirement: "RANK S",
          costSylph: 100 * (idx + 1),
          spriteLayer: "form_test",
        })
      );

      vi.spyOn(global, "fetch").mockImplementation(async (input) => {
        if (String(input).includes("/api/shop")) {
          return new Response(
            JSON.stringify({ catalog: items, inventory: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      });

      render(<ShopScreen />);

      for (const rarity of ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"] as const) {
        const badge = await screen.findByText(rarity);
        expect(badge.className).not.toMatch(
          /\bbg-zinc-800\b|\btext-zinc-300\b|\bbg-zinc-900\/80\b/
        );
        if (rarity === "COMMON") {
          expect(badge.className).toContain("bg-[var(--elevated)]");
          expect(badge.className).toContain("text-[var(--ink)]");
        } else {
          expect(badge.className).toContain("dark:text-");
          expect(badge.className).not.toMatch(/\btext-(blue|purple|amber|rose)-400\b/);
        }
      }

      const lockBadges = screen.getAllByText(/Requires RANK S/i);
      expect(lockBadges).toHaveLength(5);
      for (const lockText of lockBadges) {
        const lockBadge = lockText.closest("span");
        expect(lockBadge?.className).not.toMatch(
          /\bbg-zinc-900\/80\b|\bbg-(blue|purple|amber|rose)-950\/60\b/
        );
      }
    });

    it("AiPlannerModal uses bg-bg-overlay instead of hardcoded bg-black/70", () => {
      const { container } = render(
        <AiPlannerModal isOpen onClose={vi.fn()} />
      );
      const backdrop = container.querySelector(".bg-bg-overlay");
      expect(backdrop).not.toBeNull();
      expect(container.querySelector(".bg-black\\/70")).toBeNull();
    });
  });
});

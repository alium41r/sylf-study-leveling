"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  Suspense,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { AnimatePresence } from "framer-motion";
import { useAuth } from "../AuthProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { PagePresence, resolvePresence } from "./page-presence";
import type { QuotaInfo } from "../AiPlannerModal";
import { fetchCachedJSON } from "@/lib/client-data-cache";

const SystemFab = dynamic(() => import("./SystemFab"), { ssr: false });
const SystemOverlay = dynamic(() => import("./SystemOverlay"), { ssr: false });
const LazyAiPlannerModal = dynamic(
  () => import("../AiPlannerModal").then((m) => m.AiPlannerModal),
  { ssr: false }
);

// ============================================================
// System AI Provider — the client-side intelligence layer.
//
// One shared state for both surfaces of Sylvie:
//   • Quick AI  — the floating trigger + conversational overlay
//   • Workspace  — the dedicated /system experience (deep-linked)
//
// Both share the same backend: sessions, quota pools, agent
// routing and the Planner all run through the existing APIs.
// ============================================================

interface SystemAIContextValue {
  /** Page presence for the current route (null = no quick AI here). */
  presence: PagePresence | null;
  overlayOpen: boolean;
  openOverlay: () => void;
  closeOverlay: () => void;
  /** The chat session the overlay is continuing (null = fresh thread). */
  overlaySessionId: number | null;
  setOverlaySession: (id: number | null, session?: { id: number; title: string } | null) => void;
  chatQuota: QuotaInfo | null;
  plannerQuota: QuotaInfo | null;
  refreshQuotas: () => Promise<void>;
  /** Open the global Planner modal from the current context. */
  openPlanner: () => void;
  /** Navigate to the Sylvie workspace, optionally resuming a session. */
  openWorkspace: (sessionId?: number | null) => void;
  /** Per-account preference for the floating companion on this device. */
  companionVisible: boolean;
  toggleCompanion: () => void;
}

const SystemAIContext = createContext<SystemAIContextValue | undefined>(undefined);

export function useSystemAI(): SystemAIContextValue {
  const ctx = useContext(SystemAIContext);
  if (!ctx) throw new Error("useSystemAI must be used within SystemAIProvider");
  return ctx;
}

export function useOptionalSystemAI(): SystemAIContextValue | null {
  return useContext(SystemAIContext) ?? null;
}

export function SystemAIProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user } = useAuth();
  const { simple } = useSuperSimple();

  const [presence, setPresence] = useState<PagePresence | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayEverOpened, setOverlayEverOpened] = useState(false);
  const [overlaySessionId, setOverlaySessionId] = useState<number | null>(null);
  const [chatQuota, setChatQuota] = useState<QuotaInfo | null>(null);
  const [plannerQuota, setPlannerQuota] = useState<QuotaInfo | null>(null);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const userId = user?.id;
  const [companionPreference, setCompanionPreference] = useState<{
    userId: number;
    visible: boolean;
  } | null>(null);
  const companionVisible = userId !== undefined &&
    companionPreference?.userId === userId && companionPreference.visible;

  useEffect(() => {
    if (userId === undefined) return;
    const key = `sylf:companion-visible:${userId}`;
    const syncPreference = () => {
      let visible = true;
      try {
        visible = localStorage.getItem(key) !== "false";
      } catch {
        // The control still works when browser storage is unavailable.
      }
      setCompanionPreference({ userId, visible });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) syncPreference();
    };
    syncPreference();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [userId]);

  const toggleCompanion = useCallback(() => {
    if (userId === undefined) return;
    const visible = !companionVisible;
    setCompanionPreference({ userId, visible });
    try {
      localStorage.setItem(`sylf:companion-visible:${userId}`, String(visible));
    } catch {
      // Keep the in-memory choice for this visit.
    }
  }, [userId, companionVisible]);

  const refreshQuotas = useCallback(async () => {
    if (!userId) return;
    try {
      const apply = (data: { chat?: QuotaInfo | null; planner?: QuotaInfo | null } | null) => {
        if (data) {
          setChatQuota(data.chat || null);
          setPlannerQuota(data.planner || null);
        }
      };
      // Stale-while-revalidate: quota info mounts on every page; reuse a
      // fresh-enough snapshot instead of re-querying on each full load.
      const data = await fetchCachedJSON<{ chat?: QuotaInfo | null; planner?: QuotaInfo | null }>(
        "/api/ai-usage",
        {},
        { ttlMs: 30_000, staleMs: 120_000, onUpdate: apply }
      );
      apply(data);
    } catch (e) {
      console.error("Failed to fetch AI usage:", e);
    }
  }, [userId]);

  useEffect(() => {
    if (Boolean(user?.id)) void refreshQuotas();
  }, [user?.id, refreshQuotas]);

  // Close the overlay when it no longer applies (logout, or navigating to
  // a page without a registered presence).
  const applyPresence = useCallback((next: PagePresence | null) => {
    setPresence(next);
    if (!next) setOverlayOpen(false);
  }, []);

  const openOverlay = useCallback(() => {
    setOverlayEverOpened(true);
    setOverlayOpen(true);
  }, []);
  const closeOverlay = useCallback(() => setOverlayOpen(false), []);

  const setOverlaySession = useCallback(
    (id: number | null) => {
      setOverlaySessionId(id);
    },
    []
  );

  const openPlanner = useCallback(() => {
    setPlannerOpen(true);
  }, []);

  const openWorkspace = useCallback(
    (sessionId?: number | null) => {
      setOverlayOpen(false);
      router.push(`/system${sessionId ? `?session=${sessionId}` : ""}`);
    },
    [router]
  );

  const value = useMemo<SystemAIContextValue>(
    () => ({
      presence,
      overlayOpen,
      openOverlay,
      closeOverlay,
      overlaySessionId,
      setOverlaySession,
      chatQuota,
      plannerQuota,
      refreshQuotas,
      openPlanner,
      openWorkspace,
      companionVisible,
      toggleCompanion,
    }),
    [
      presence,
      overlayOpen,
      openOverlay,
      closeOverlay,
      overlaySessionId,
      setOverlaySession,
      chatQuota,
      plannerQuota,
      refreshQuotas,
      openPlanner,
      openWorkspace,
      companionVisible,
      toggleCompanion,
    ]
  );

  return (
    <SystemAIContext.Provider value={value}>
      {children}

      {/* Tracks the route (including query strings like ?tab=quests) inside
          a Suspense boundary, as required for useSearchParams. */}
      <Suspense fallback={null}>
        <PresenceTracker enabled={!!user} onPresence={applyPresence} />
      </Suspense>

      {/* ── Lightweight global access point (only where it belongs) ── */}
      {user ? (
        <AnimatePresence>
          {presence && companionVisible && !overlayOpen && !simple && (
            <SystemFab presence={presence} chatQuota={chatQuota} onClick={openOverlay} />
          )}
        </AnimatePresence>
      ) : null}

      {/* ── Quick conversational overlay (stays mounted after first open so AnimatePresence exit runs cleanly) ── */}
      {user && overlayEverOpened ? (
        <SystemOverlay
          key={userId ?? "signed-out"}
          open={overlayOpen && !!presence}
          presence={presence}
          chatQuota={chatQuota}
          sessionId={overlaySessionId}
          onSessionChange={setOverlaySession}
          onQuotaRefresh={refreshQuotas}
          onOpenWorkspace={openWorkspace}
          onOpenPlanner={openPlanner}
          onClose={closeOverlay}
        />
      ) : null}

      {/* ── Global Planner (launched from any context's quick actions) ── */}
      {user && plannerOpen && (
        <LazyAiPlannerModal
          isOpen={plannerOpen}
          onClose={() => setPlannerOpen(false)}
          quota={plannerQuota}
          onQuotaRefresh={refreshQuotas}
          sessionId={overlaySessionId}
          onPlanCreated={(plan: { sessionId?: number } | null | undefined) => {
            // Keep the overlay's "Open workspace" linked to the thread that
            // received the generated plan.
            if (plan?.sessionId) setOverlaySessionId(plan.sessionId);
            refreshQuotas();
          }}
        />
      )}
    </SystemAIContext.Provider>
  );
}

/**
 * Resolves page presence reactively — including query-string changes that
 * keep the pathname identical (e.g. /goals?tab=quests).
 */
function PresenceTracker({
  enabled,
  onPresence,
}: {
  enabled: boolean;
  onPresence: (p: PagePresence | null) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!enabled || !pathname) {
      onPresence(null);
      return;
    }
    onPresence(resolvePresence(pathname, searchParams.toString()));
  }, [enabled, pathname, searchParams, onPresence]);

  return null;
}

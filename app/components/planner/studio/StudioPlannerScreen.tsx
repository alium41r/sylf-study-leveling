"use client";

import { AlertCircle, ChevronDown, RefreshCw } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { ListSkeleton } from "@/app/components/ui/DeferredLoading";
import type { SylviePlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";
import { useWebStudio } from "./useWebStudio";
import StudioPlannerWorkspace from "./StudioPlannerWorkspace";
import s from "./StudioPlanner.module.css";

/**
 * Unified web/mobile Planning Studio screen. Used both inside Sylvie's Planner tab
 * (`embedded`) and on the standalone `/planner` route.
 */
export default function StudioPlannerScreen({
  embedded = false,
  handoff,
  onHandoffConsumed,
  initialGoal,
  initialPlanKey,
  onQuotaRefresh,
}: {
  embedded?: boolean;
  handoff?: SylviePlannerHandoff;
  onHandoffConsumed?: () => void;
  initialGoal?: string;
  initialPlanKey?: string;
  onQuotaRefresh?: () => void;
}) {
  const { user, isLoading: authLoading, refreshStats } = useAuth();
  const studio = useWebStudio({
    userId: user?.id,
    authLoading,
    onApplied: () => {
      onQuotaRefresh?.();
      void refreshStats();
    },
  });

  const deferred = useDeferredLoading(studio.loading, {
    stickyReady: true,
    resetKey: user?.id ?? "guest",
  });

  if (!studio.state || !studio.state.readiness.enabled) {
    return (
      <section className={s.root}>
        <div className={s.stage}>
          <header className={s.top}>
            <div className={s.brand}>
              {embedded ? <h2>Planner</h2> : <h1>Planner</h1>}
            </div>
            <div className={s.switcher} style={{ opacity: 0.5, pointerEvents: "none" }} aria-hidden="true">
              <span>Plans</span>
              <ChevronDown size={13} />
            </div>
            {!embedded && (
              <ImmersiveModeButton
                variant="header-pill"
                className="hidden md:inline-flex"
              />
            )}
          </header>
          <div className={s.gate}>
            {studio.loading || !deferred.showContent ? (
              deferred.showSkeleton ? (
                <ListSkeleton
                  rows={3}
                  showHeader
                  minHeight={240}
                  className="max-w-xl"
                  slow={deferred.slow}
                  onRetry={() => void studio.open()}
                  label="Loading Planner..."
                />
              ) : (
                <div className="w-full max-w-xl min-h-[240px]" aria-busy="true" />
              )
            ) : (
              <div style={{ display: "grid", justifyItems: "center", gap: 10, maxWidth: 380 }}>
                <AlertCircle size={22} style={{ color: "var(--pl-bad)" }} />
                <h2>
                  {studio.error
                    ? "Planner could not open"
                    : "Planning Studio is unavailable"}
                </h2>
                <p className={s.muted} role={studio.error ? "alert" : undefined}>
                  {studio.error ??
                    studio.state?.readiness.reason ??
                    "Check back in a moment."}
                </p>
                <button
                  type="button"
                  className={s.button}
                  onClick={() => void studio.open()}
                >
                  <RefreshCw size={13} /> Try again
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <StudioPlannerWorkspace
      key={`${user?.id ?? "guest"}:${initialPlanKey ?? "new"}`}
      studio={studio}
      embedded={embedded}
      handoff={handoff}
      onHandoffConsumed={onHandoffConsumed}
      initialGoal={initialGoal}
      initialPlanKey={initialPlanKey}
    />
  );
}

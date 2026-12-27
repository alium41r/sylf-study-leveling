"use client";

import StudioPlannerScreen from "../../components/planner/studio/StudioPlannerScreen";
import type { QuotaInfo } from "../../components/system/quota-types";
import type { SylviePlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";

interface PlannerTabProps {
  handoff?: SylviePlannerHandoff;
  onHandoffConsumed?: () => void;
  plannerQuota?: QuotaInfo | null;
  sessionId?: number | null;
  onQuotaRefresh: () => void;
  onComplete?: (result: unknown) => void;
  onViewConversation?: () => void;
}

/**
 * The Planner tab inside Sylvie's workspace renders the Planning Studio
 * directly in embedded mode.
 */
export default function PlannerTab({
  handoff,
  onHandoffConsumed,
  onQuotaRefresh,
}: PlannerTabProps) {
  return (
    <StudioPlannerScreen
      embedded
      handoff={handoff}
      onHandoffConsumed={onHandoffConsumed}
      initialGoal={handoff?.request}
      onQuotaRefresh={onQuotaRefresh}
    />
  );
}

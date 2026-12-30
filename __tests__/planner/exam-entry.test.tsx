import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import PlannerTab from "@/app/system/components/PlannerTab";
import { preparePlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";

vi.mock("@/app/components/planner/studio/StudioPlannerScreen", () => ({
  default: ({
    embedded,
    initialGoal,
  }: {
    embedded?: boolean;
    initialGoal?: string;
  }) => (
    <div>
      Planning Studio ({embedded ? "embedded" : "standalone"})
      {initialGoal ? `: ${initialGoal}` : ""}
    </div>
  ),
}));
afterEach(cleanup);

describe("Sylvie Planner tab", () => {
  it("renders the embedded Planning Studio directly", () => {
    render(
      <PlannerTab
        plannerQuota={null}
        sessionId={null}
        onQuotaRefresh={vi.fn()}
        onComplete={vi.fn()}
        onViewConversation={vi.fn()}
      />
    );
    expect(screen.getByText("Planning Studio (embedded)")).toBeInTheDocument();
  });

  it("forwards a Sylvie handoff request as the initial goal", () => {
    const handoff = preparePlannerHandoff({
      id: "handoff-test-1",
      message: "Help me plan my calculus exam revision",
    });
    render(
      <PlannerTab
        handoff={handoff}
        plannerQuota={null}
        sessionId={null}
        onQuotaRefresh={vi.fn()}
        onComplete={vi.fn()}
        onViewConversation={vi.fn()}
      />
    );
    expect(
      screen.getByText(
        "Planning Studio (embedded): Help me plan my calculus exam revision"
      )
    ).toBeInTheDocument();
  });
});

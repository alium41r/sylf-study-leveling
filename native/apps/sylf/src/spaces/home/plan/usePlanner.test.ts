import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("@sylf/design-system", () => ({
  useNotice: () => () => undefined,
}));
vi.mock("../../../shell/backend", () => ({
  useLiveBackend: () => null,
}));
vi.mock("../../../shell/account/failure", () => ({
  describeFailureText: () => "",
}));
vi.mock("../circle/useSeen", () => ({
  useDestinationSeen: () => false,
}));
vi.mock("./usePlan", () => ({
  refreshPlan: () => undefined,
}));

import { shouldPollPlanner } from "./usePlanner";

describe("shouldPollPlanner", () => {
  it("polls only while running, seen on Plan, and foregrounded", () => {
    expect(shouldPollPlanner(true, true, "active")).toBe(true);
  });

  it("pauses when not running, when Plan is hidden, or when backgrounded", () => {
    expect(shouldPollPlanner(false, true, "active")).toBe(false);
    expect(shouldPollPlanner(true, false, "active")).toBe(false);
    expect(shouldPollPlanner(true, true, "background")).toBe(false);
    expect(shouldPollPlanner(true, true, "inactive")).toBe(false);
  });
});

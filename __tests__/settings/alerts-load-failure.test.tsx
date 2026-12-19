// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

vi.mock("@/app/components/BackToSettings", () => ({ default: () => null }));
vi.mock("@/lib/client-data-cache", () => ({
  fetchCachedJSON: vi.fn().mockRejectedValue(new Error("500")),
  invalidateClientCache: vi.fn(),
  readCachedJSON: vi.fn().mockReturnValue(null),
}));

import { NotificationsSettingsScreen } from "@/app/settings/notifications/components/NotificationsSettingsScreen";

describe("Alerts load failure", () => {
  it("shows an error with retry, not invented default switches", async () => {
    render(<NotificationsSettingsScreen />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeDefined());
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
  });
});

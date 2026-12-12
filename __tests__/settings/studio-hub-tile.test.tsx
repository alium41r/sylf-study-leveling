import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { SettingsProvider, useSettings } from "@/app/components/SettingsContext";
import SettingsPanel from "@/app/components/SettingsPanel";

const auth = vi.hoisted(() => ({ isAdmin: false }));
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: 1, name: "Scholar", isAdmin: auth.isAdmin, resourceRequests: 0 }, logout: vi.fn() }),
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push, prefetch: vi.fn() }),
  usePathname: () => "/dashboard",
}));

function Opener() {
  const { openSettings } = useSettings();
  return <button onClick={openSettings}>open-hub</button>;
}

function renderHub() {
  render(
    <SettingsProvider>
      <Opener />
      <SettingsPanel />
    </SettingsProvider>,
  );
  act(() => {
    screen.getByText("open-hub").click();
  });
}

describe("Studio in the System Hub", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isAdmin = false;
  });

  it("is hidden from people who are not administrators", () => {
    renderHub();
    expect(screen.queryByRole("button", { name: /Studio/ })).toBeNull();
    expect(screen.queryByText("ADMIN")).toBeNull();
  });

  it("appears in the ADMIN group for administrators and opens /settings/studio", () => {
    auth.isAdmin = true;
    renderHub();
    expect(screen.getByText("ADMIN")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Studio/ }));
    expect(push).toHaveBeenCalledWith("/settings/studio");
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HubPage, HubCard, HubGrid, Ring, HubSheet, HubState, StatTile } from "@/app/settings/components/hub";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/components/SettingsContext", () => ({
  useSettings: () => ({ openSettings: vi.fn(), originRoute: "/dashboard" }),
}));

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value() {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value() {
      this.removeAttribute("open");
    },
  });
});

describe("hub kit", () => {
  it("HubPage has an icon-only back control and one h1", () => {
    render(
      <HubPage title="Stats" action={<span>act</span>} tabs={<span>tabs</span>}>
        body
      </HubPage>
    );
    expect(screen.getByRole("button", { name: "Back to System Hub" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Stats" })).toBeTruthy();
    expect(screen.getByText("act")).toBeTruthy();
  });

  it("Ring exposes meter values and clamps", () => {
    render(<Ring value={150} max={100} label="XP">x</Ring>);
    const meter = screen.getByRole("meter", { name: "XP" });
    expect(meter.getAttribute("aria-valuenow")).toBe("100");
    expect(meter.getAttribute("aria-valuemax")).toBe("100");
    expect(meter.getAttribute("aria-valuemin")).toBe("0");
  });

  it("HubSheet mounts children only while open and closes on X and Escape-cancel", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <HubSheet open={false} onClose={onClose} title="Week">
        <p>inside</p>
      </HubSheet>
    );
    expect(screen.queryByText("inside")).toBeNull();
    rerender(
      <HubSheet open onClose={onClose} title="Week">
        <p>inside</p>
      </HubSheet>
    );
    expect(screen.getByText("inside")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close Week" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const dialog = document.querySelector("dialog") as HTMLDialogElement;
    const cancel = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
    rerender(
      <HubSheet open={false} onClose={onClose} title="Week">
        <p>inside</p>
      </HubSheet>
    );
    expect(screen.queryByText("inside")).toBeNull();
  });

  it("HubCard renders a real button when clickable", () => {
    const onClick = vi.fn();
    render(
      <HubGrid>
        <HubCard title="Open" onClick={onClick} span={2}>
          x
        </HubCard>
        <StatTile icon={<i />} value={3} label="Streak" />
      </HubGrid>
    );
    fireEvent.click(screen.getByRole("button", { name: /Open/ }));
    expect(onClick).toHaveBeenCalled();
    expect(screen.getByText("Streak")).toBeTruthy();
  });

  it("HubState uses status/alert roles and retry", () => {
    const retry = vi.fn();
    const { rerender } = render(<HubState loading title="Loading" />);
    expect(screen.getByRole("status")).toBeTruthy();
    rerender(<HubState title="Failed" onRetry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(retry).toHaveBeenCalled();
  });
});

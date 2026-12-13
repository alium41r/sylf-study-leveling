/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";

vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ refreshStats: vi.fn().mockResolvedValue(undefined) }) }));

import { ProfileCustomizationStudio } from "@/app/components/profile/ProfileCustomizationStudio";

const user = { id: "u1", username: "ali", name: "Ali", avatarUrl: null, bannerUrl: null, bio: "", hunterRank: "E", level: 1, streakDays: 0, characterConfig: {}, socialLinks: {}, connectedAccounts: {} };

function renderStudio() {
  return render(<ProfileCustomizationStudio user={user as never} onClose={vi.fn()} onSaved={vi.fn()} renderPreview={() => <div>preview card</div>} />);
}

describe("Profile Studio on phones", () => {
  it("switches between the editor and the live preview", () => {
    const { container } = renderStudio();
    const split = container.querySelector("[data-pane]") as HTMLElement;
    expect(split.getAttribute("data-pane")).toBe("edit");
    const edit = screen.getByRole("button", { name: "Edit" });
    const preview = screen.getByRole("button", { name: "Preview" });
    expect(edit.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(preview);
    expect(split.getAttribute("data-pane")).toBe("preview");
    expect(preview.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(edit);
    expect(split.getAttribute("data-pane")).toBe("edit");
  });

  it("keeps header actions named when their labels collapse to icons", () => {
    renderStudio();
    expect(screen.getByRole("button", { name: "Surprise me" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reset" })).toBeTruthy();
  });

  it("the stylesheet shows one pane under 900px, 16px fields under 600px and safe-area padding", () => {
    const css = readFileSync("app/components/profile/ProfileCustomizationStudio.module.css", "utf8");
    expect(css).toMatch(/\[data-pane="edit"\] \.previewCol\s*{\s*display: none/);
    expect(css).toMatch(/\.searchInput\s*{\s*font-size: 16px/);
    const modal = readFileSync("app/components/profile/PublicProfileModal.module.css", "utf8");
    expect(modal).toContain("env(safe-area-inset-bottom)");
  });
});

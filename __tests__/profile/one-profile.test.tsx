import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const openProfile = vi.fn();
const replace = vi.fn();
vi.mock("@/app/components/ProfileModalContext", () => ({ useProfileModal: () => ({ openProfile }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));

import { ProfileIdentityCard } from "@/app/dashboard/components/ProfileIdentityCard";
import { OpenProfile } from "@/app/profile/[username]/OpenProfile";

describe("one profile everywhere", () => {
  beforeEach(() => { openProfile.mockClear(); replace.mockClear(); });

  it("the Dashboard card opens the socials profile, to view or to customize", () => {
    render(<ProfileIdentityCard user={{ name: "Ali", username: "ali", level: 7, hunterRank: "D", activeTitle: "Scholar" }} />);
    expect(screen.getByText("@ali")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /view profile/i }));
    expect(openProfile).toHaveBeenLastCalledWith("ali");
    fireEvent.click(screen.getByRole("button", { name: "Customize profile" }));
    expect(openProfile).toHaveBeenLastCalledWith("ali", { mode: "customize" });
  });

  it("draws the card from the Profile Studio style saved with the account", () => {
    const { container } = render(<ProfileIdentityCard user={{ username: "ali", characterConfig: { profileStyle: { pronouns: "they/them" } } }} />);
    expect((container.firstChild as HTMLElement).getAttribute("style")).toContain("--ps-");
  });

  it("an old /profile/<name> link opens the socials profile over the Dashboard", () => {
    render(<OpenProfile username="friend" />);
    expect(openProfile).toHaveBeenCalledWith("friend");
    expect(replace).toHaveBeenCalledWith("/dashboard");
  });
});

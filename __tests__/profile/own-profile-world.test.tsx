import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { PublicProfileClient } from "@/app/profile/[username]/PublicProfileClient";

// Your own profile address. With Sylf World on it opens Profile Studio in the Locker; while World is switched off
// (lib/sylf-world.ts) the Locker shows only its in-development screen, so the profile shows in place, without the
// actions meant for other people.

// Stable objects, as the real router and auth context are: the profile fetch effect depends on both.
const state = vi.hoisted(() => {
  const replace = vi.fn();
  return { world: false, replace, router: { replace, push: () => {} }, auth: { user: { id: 1, username: "ali" }, isLoading: false } };
});

vi.mock("@/lib/sylf-world", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sylf-world")>()),
  get WORLD_ENABLED() {
    return state.world;
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => state.router,
  usePathname: () => "/profile/ali",
}));
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => state.auth,
}));

const profile = { id: 1, username: "ali", name: "Ali", level: 4, hunterRank: "E" };

beforeEach(() => {
  state.replace.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({ profile, relationship: "PUBLIC", permissions: { canSendFriendRequest: false, canSendMessage: false, canBlock: false, canUnblock: false } }),
        { status: 200 }
      )
    )
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderOwnProfile() {
  await act(async () => {
    render(<PublicProfileClient username="ali" initialProfile={profile} initialPermissions={{ canSendFriendRequest: false, canSendMessage: false, canBlock: false }} />);
  });
}

describe("your own profile address", () => {
  it("shows your profile in place while Sylf World is switched off", async () => {
    state.world = false;
    await renderOwnProfile();
    expect(state.replace).not.toHaveBeenCalled();
    expect(screen.getAllByText(/ali/i).length).toBeGreaterThan(0);
    expect(screen.queryByTitle("More Options")).toBeNull();
    expect(screen.queryByText("Add Friend")).toBeNull();
    expect(screen.queryByText("Message")).toBeNull();
  });

  it("opens Profile Studio in the Locker when Sylf World is on", async () => {
    state.world = true;
    await renderOwnProfile();
    expect(state.replace).toHaveBeenCalledWith("/locker?tab=identity");
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import nextConfig from "@/next.config";
import { WorldOnComputer } from "@/app/components/world/WorldOnComputer";

// The old Shop and Locker pages are places inside /world: their addresses lead there, and the mobile client says Sylf
// World needs a computer.

afterEach(cleanup);

describe("old Shop and Locker addresses", () => {
  it.each([
    ["/shop/:path*", "/world?open=market"],
    ["/inventory/:path*", "/world?open=market"],
    ["/locker/:path*", "/world?open=locker"],
  ])("%s leads to %s", async (source, destination) => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toContainEqual({ source, destination, permanent: false });
  });
});

describe("the computer notice", () => {
  it("says Sylf World needs a computer and offers a way Home", () => {
    render(<WorldOnComputer />);
    expect(screen.getByRole("heading", { name: "Sylf World", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("On a computer")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/dashboard");
  });
});

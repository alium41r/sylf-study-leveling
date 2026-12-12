import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import LockerLayout from "@/app/locker/layout";
import ShopLayout from "@/app/shop/layout";
import InventoryLayout from "@/app/inventory/layout";
import { WorldGate } from "@/app/components/world/WorldGate";

// Sylf World's pages while World is switched off (lib/sylf-world.ts): every World address shows the in-development screen,
// and the page itself is never rendered. The pages, their components and the APIs stay in the code.

afterEach(cleanup);

function expectPlaceholder() {
  expect(screen.getByRole("heading", { name: "Sylf World", level: 1 })).toBeInTheDocument();
  expect(screen.getByText("In development")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/dashboard");
  expect(document.querySelector("[data-world-in-development]")).toBeInTheDocument();
}

describe("Sylf World routes while World is switched off", () => {
  it.each([
    ["/locker", LockerLayout],
    ["/shop", ShopLayout],
    ["/inventory", InventoryLayout],
  ])("%s shows the in-development screen instead of the page", (_path, Layout) => {
    render(
      <Layout>
        <p>The real page</p>
      </Layout>
    );
    expectPlaceholder();
    expect(screen.queryByText("The real page")).toBeNull();
  });

  it("brings the page back when World is switched on", () => {
    render(
      <WorldGate enabled>
        <p>The real page</p>
      </WorldGate>
    );
    expect(screen.getByText("The real page")).toBeInTheDocument();
    expect(document.querySelector("[data-world-in-development]")).toBeNull();
  });
});

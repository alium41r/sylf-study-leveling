/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Locker } from "@/app/world/components/Locker";
import { Market } from "@/app/world/components/Market";
import type { ActionResult } from "@/lib/world/contracts";
import { MARKET } from "@/lib/world/market/catalog";
import { fake, progress } from "./fake-engine";

afterEach(cleanup);
const settle = () => act(async () => {});

const open = (patch: Record<string, unknown> = {}, onPaid = vi.fn()) => {
  const world = fake(patch);
  render(<Market engine={world.typed} playerName="Mira" onClose={vi.fn()} onPaid={onPaid} />);
  return { world, onPaid, market: screen.getByRole("dialog", { name: "Market" }) };
};
const shelf = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const pick = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));

describe("the Market", () => {
  it("shows the balance and opens on the studies shelf, with a shelf for every group", () => {
    const { market } = open();
    expect(market).toHaveTextContent("1,000 Sylph");
    expect(screen.getByRole("radio", { name: "For your studies" })).toHaveAttribute("aria-checked", "true");
    for (const item of MARKET) {
      expect(["studies", "materials", "tools", "blocks", "designs", "furniture", "clothes", "flight", "pet", "quests"]).toContain(item.group);
    }
    expect(screen.getByRole("radio", { name: "Jobs" })).toBeInTheDocument();
  });

  it("opens on the thing a link asked for", () => {
    const world = fake();
    render(<Market engine={world.typed} playerName="Mira" item="wear:hat-wool" onClose={vi.fn()} onPaid={vi.fn()} />);
    expect(screen.getByRole("radio", { name: "Clothes" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("heading", { name: "Woollen hat" })).toBeInTheDocument();
  });

  it("keeps supplies up to their limit, says where they are used and tells the rest of Sylf", async () => {
    const heard = vi.fn();
    window.addEventListener("sylf:world-goods", heard);
    const stock = { "good:streak-shield": 1, "good:warm-tea": 3, "good:day-off": 0, "good:candle": 0 };
    const { world } = open({ story: progress({ sylph: 9000, stock }) });
    pick(/Streak shield/);
    expect(screen.getByText("Your weekly streak")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "How many" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Buy for 3,000 Sylph" }));
    await settle();
    expect(world.engine.buy).toHaveBeenCalledWith("good:streak-shield", 1);
    expect(heard).toHaveBeenCalledTimes(1);
    pick(/Warm tea/);
    expect(screen.queryByRole("button", { name: /^Buy for/ })).not.toBeInTheDocument();
    window.removeEventListener("sylf:world-goods", heard);
  });

  it("lights a candle from the stock, and then says until when it burns", async () => {
    const stock = { "good:streak-shield": 0, "good:warm-tea": 0, "good:day-off": 0, "good:candle": 2 };
    const { world } = open({ story: progress({ stock }) });
    pick(/Keeper's candle/);
    fireEvent.click(screen.getByRole("button", { name: "Light a candle" }));
    await settle();
    expect(world.engine.lightCandle).toHaveBeenCalledTimes(1);
    world.set({ story: progress({ stock, candle: { litAt: new Date().toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString(), minutes: 35 } }) });
    expect(screen.getByText(/A candle is burning until/)).toBeInTheDocument();
    expect(screen.getByText("35 of 120 minutes counted")).toBeInTheDocument();
  });

  it("buys materials by the bundle, once per press, and says what happened", async () => {
    const { world } = open();
    shelf("Materials");
    pick(/Timber/);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    let answer!: (result: ActionResult) => void;
    world.engine.buy.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const button = screen.getByRole("button", { name: "Buy for 600 Sylph" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(world.engine.buy).toHaveBeenCalledTimes(1);
    expect(world.engine.buy).toHaveBeenCalledWith("material:timber", 3);
    expect(screen.getByRole("button", { name: "Buying…" })).toBeDisabled();
    await act(async () => answer({ ok: true }));
    expect(screen.getByText("300 timber is yours. 600 Sylph spent.")).toBeInTheDocument();
  });

  it("keeps a refusal where it was asked", async () => {
    const { world } = open();
    shelf("Materials");
    world.engine.buy.mockResolvedValue({ ok: false, code: "insufficient", message: "Not enough Sylph." });
    fireEvent.click(screen.getByRole("button", { name: /^Buy for/ }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Not enough Sylph.");
  });

  it("says how much is missing and what the next level pays", () => {
    open({ story: progress({ sylph: 100, level: 4 }) });
    shelf("Clothes");
    pick(/Woollen hat/);
    expect(screen.getByText(/You need/)).toHaveTextContent("You need 400 more Sylph. Level 5 pays 1,500.");
    expect(screen.getByRole("button", { name: "Buy for 500 Sylph" })).toBeDisabled();
    pick(/Plain cape/);
    expect(screen.getByText(/Sold from level/)).toHaveTextContent("Sold from level 5. You are level 4.");
  });

  it("does not sell what is already owned", () => {
    open({ story: progress({ owned: ["wear:hat-wool"] }) });
    shelf("Clothes");
    pick(/Woollen hat/);
    expect(screen.queryByRole("button", { name: /^Buy for/ })).not.toBeInTheDocument();
    expect(screen.getByText("In your Locker.")).toBeInTheDocument();
  });

  it("takes a job on its terms, and gives it up only after asking", async () => {
    const { world } = open();
    shelf("Jobs");
    expect(screen.getByText(/If you miss it/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take it for 200 Sylph" }));
    await settle();
    expect(world.engine.takeJob).toHaveBeenCalledWith("lamplighter");
    world.set({ story: progress({ job: { id: "lamplighter", takenAt: new Date().toISOString(), dueAt: new Date(Date.now() + 5 * 86_400_000 - 60_000).toISOString(), tasks: [{ id: "days", have: 1, need: 3 }], ready: false, late: false } }) });
    expect(screen.getByText("5 days left")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hand it in" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Give up the job" }));
    expect(world.engine.leaveJob).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, give it up" }));
    await settle();
    expect(world.engine.leaveJob).toHaveBeenCalledTimes(1);
  });

  it("finishes a side quest and reports what it paid", async () => {
    const paid = { xp: 150, sylph: 450, bag: {}, items: ["wear:scarf-red"], levelsGained: 0, didRankUp: false };
    const { world, onPaid } = open({ story: progress({ owned: ["quest:lost-mitten"], quests: [{ id: "lost-mitten", tasks: [{ id: "study", have: 60, need: 60 }], ready: true }] }) });
    world.engine.finishQuest.mockResolvedValue({ ok: true, paid });
    shelf("Side quests");
    pick(/The lost mitten/);
    fireEvent.click(screen.getByRole("button", { name: "Finish it" }));
    await settle();
    expect(onPaid).toHaveBeenCalledWith("The lost mitten", paid);
  });
});

describe("the Locker", () => {
  const locker = (patch: Record<string, unknown> = {}) => {
    const world = fake(patch);
    render(<Locker engine={world.typed} playerName="Mira" onClose={vi.fn()} onPlace={vi.fn()} />);
    return world;
  };

  it("wears what is owned and only hints at the rest", () => {
    const world = locker({ story: progress({ owned: ["wear:hat-wool"] }) });
    fireEvent.click(screen.getByRole("button", { name: "Woollen hat" }));
    expect(world.engine.setWear).toHaveBeenCalledWith("head", "wear:hat-wool");
    const head = screen.getByRole("list", { name: "Head" });
    expect(within(head).getAllByRole("img", { name: "Something: Not found yet" }).length).toBeGreaterThan(0);
    expect(within(head).getByRole("img", { name: /Big ribbon: In the Market/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Face, hair and colours"));
    fireEvent.click(screen.getByRole("radio", { name: /Long/ }));
    expect(world.engine.setAvatar).toHaveBeenLastCalledWith(expect.objectContaining({ hairStyle: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Tunic: Teal" }));
    expect(world.engine.setAvatar).toHaveBeenLastCalledWith(expect.objectContaining({ tunic: 0x6f98a0 }));
  });

  it("tells the pet what to do and renames it", () => {
    const world = locker({ story: progress({ owned: ["pet:bell"] }) });
    fireEvent.click(screen.getByRole("radio", { name: "Pet" }));
    fireEvent.click(screen.getByRole("button", { name: "Come here" }));
    expect(world.engine.tellPet).toHaveBeenCalledWith("call");
    fireEvent.click(screen.getByRole("button", { name: "Small bell" }));
    expect(world.engine.setPetWear).toHaveBeenCalledWith("pet:bell", true);
    fireEvent.change(screen.getByLabelText("Your pet's name"), { target: { value: "Moss" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Rename" })[0]);
    expect(world.engine.rename).toHaveBeenCalledWith({ pet: "Moss" });
  });

  it("shows keepsakes from finished chapters and deletes a design only after asking", () => {
    const world = locker({ story: progress({ chapter: 2 }), savedBlueprints: [{ id: "d1", name: "Porch" }] });
    fireEvent.click(screen.getByRole("radio", { name: "Keepsakes" }));
    expect(screen.getByText("A trimmed wick")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Designs" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Porch" }));
    expect(world.engine.deleteBlueprint).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));
    expect(world.engine.deleteBlueprint).toHaveBeenCalledWith("d1");
  });
});

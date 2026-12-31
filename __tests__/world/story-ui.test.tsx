/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldInterface } from "@/app/world/components/WorldInterface";
import { CHAPTERS } from "@/lib/world/story/chapters";
import { fake, progress } from "./fake-engine";

const mocks = vi.hoisted(() => ({ refreshStats: vi.fn(async () => {}) }));
vi.mock("@/app/world/useCompany", () => ({ useCompany: () => "off" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ refreshStats: mocks.refreshStats }) }));
vi.mock("@/app/components/AcousticsContext", () => ({ useAcoustics: () => ({ isPlaying: false }) }));
vi.mock("@/app/components/CustomAudioContext", () => ({ useCustomAudio: () => ({ isPlaying: false }) }));

const show = (world: ReturnType<typeof fake>) =>
  render(
    <WorldInterface engine={world.typed} userKey="7" playerName="Mira" elsewhere={false} history={{ list: async () => [], restore: async () => true }}
      onHome={vi.fn()} onGate={vi.fn()} onReload={vi.fn()} />,
  );
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? window, { key });
const settle = () => act(async () => {});

beforeEach(() => {
  localStorage.clear();
  mocks.refreshStats.mockClear();
});
afterEach(cleanup);

const line = { by: "sylvie", text: "You came. I had started to wonder." } as const;
const scene = (patch: Record<string, unknown> = {}) => ({ kind: "arrival", chapter: 1, line, index: 0, count: 8, asksPromise: false, ...patch });

describe("dialogue", () => {
  it("has the screen to itself, goes on by key or click, and can be skipped", () => {
    const world = fake({ scene: scene() });
    show(world);
    expect(screen.getByRole("dialog", { name: "Sylvie is speaking" })).toHaveTextContent(line.text);
    expect(screen.queryByRole("navigation", { name: "World tools" })).not.toBeInTheDocument();
    press(" ");
    press("Enter");
    press("e");
    expect(world.engine.advanceScene).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByText(line.text));
    expect(world.engine.advanceScene).toHaveBeenCalledTimes(4);
    press("m");
    press("j");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    press("Escape");
    expect(world.engine.skipScene).toHaveBeenCalledTimes(1);
  });

  it("takes replies by number and does not go on without one", () => {
    const world = fake({ scene: scene({ line: { ...line, replies: [{ say: "Who are you?", answer: "" }, { say: "Did I write this?", answer: "" }] } }) });
    show(world);
    press(" ");
    fireEvent.click(screen.getByText(line.text));
    expect(world.engine.advanceScene).not.toHaveBeenCalled();
    press("2");
    expect(world.engine.advanceScene).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: /Who are you/ }));
    expect(world.engine.advanceScene).toHaveBeenLastCalledWith(0);
  });

  it("asks for the promise, and lets it wait", () => {
    const world = fake({ scene: scene({ asksPromise: true }) });
    show(world);
    const field = screen.getByLabelText("I came here to become…");
    expect(field).toHaveFocus();
    expect(screen.getByRole("button", { name: "Write it down" })).toBeDisabled();
    press("e");
    expect(world.engine.advanceScene).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "  someone who finishes " } });
    fireEvent.click(screen.getByRole("button", { name: "Write it down" }));
    expect(world.engine.setPromise).toHaveBeenCalledWith("someone who finishes");
    expect(world.engine.advanceScene).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Decide later" }));
    expect(world.engine.advanceScene).toHaveBeenCalledTimes(2);
    // Putting it off writes nothing, so the chapter's task stays open.
    expect(world.engine.setPromise).toHaveBeenCalledTimes(1);
  });
});

describe("the story card", () => {
  const tasks = [{ id: "promise", have: 1, need: 1 }, { id: "study", have: 10, need: 25 }];

  it("says the next step, opens to all of them and can be put away for the chapter", () => {
    vi.useFakeTimers();
    const world = fake({ story: progress({ tasks }) });
    show(world);
    act(() => void vi.advanceTimersByTime(3000));
    const card = screen.getByRole("region", { name: "Story" });
    expect(card).toHaveTextContent(CHAPTERS[0].title);
    fireEvent.click(within(card).getByRole("button", { expanded: false }));
    expect(card).toHaveTextContent("10 min of 25 min");
    expect(card).toHaveTextContent("Meet Ember");
    fireEvent.click(within(card).getByRole("button", { name: "Hide until the next chapter" }));
    expect(screen.queryByRole("region", { name: "Story" })).not.toBeInTheDocument();
    world.set({ story: progress({ chapter: 2, level: 4 }) });
    expect(screen.getByRole("region", { name: "Story" })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("opens the Book when the page is ready", () => {
    vi.useFakeTimers();
    show(fake({ story: progress({ tasks, ready: true }) }));
    act(() => void vi.advanceTimersByTime(3000));
    fireEvent.click(screen.getByRole("button", { name: /The page is ready/ }));
    expect(screen.getByRole("dialog", { name: "The Book" })).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe("the Book", () => {
  const open = (patch: Record<string, unknown>) => {
    const world = fake(patch);
    show(world);
    press("j");
    return { world, book: screen.getByRole("dialog", { name: "The Book" }) };
  };

  it("keeps later chapters unnamed and turns the page when ready, paying after the story has spoken", async () => {
    const { world, book } = open({ story: progress({ ready: true, level: 9 }) });
    expect(within(book).getAllByRole("button", { name: /Not written yet/ })).toHaveLength(6);
    expect(book).not.toHaveTextContent(CHAPTERS[1].title);
    const paid = { xp: 125, sylph: 500, bag: { earth: 120 }, items: ["prop:pet-bed"], levelsGained: 1, didRankUp: false };
    world.engine.finishChapter.mockImplementation(async () => {
      world.set({ scene: scene({ kind: "close" }), story: progress({ chapter: 2 }) });
      return { ok: true, paid };
    });
    fireEvent.click(within(book).getByRole("button", { name: "Turn the page" }));
    await settle();
    expect(world.engine.finishChapter).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Chapter 1 is written")).not.toBeInTheDocument();
    expect(mocks.refreshStats).not.toHaveBeenCalled();
    world.set({ scene: null });
    expect(screen.getByText("Chapter 1 is written")).toBeInTheDocument();
    expect(screen.getByText("+500")).toBeInTheDocument();
    expect(mocks.refreshStats).toHaveBeenCalled();
    press("Escape");
    expect(screen.queryByText("Chapter 1 is written")).not.toBeInTheDocument();
  });

  it("leaves the promise task open until something is written", () => {
    const { book } = open({ story: progress({ tasks: [{ id: "promise", have: 0, need: 1 }] }) });
    expect(within(book).getByText("Write your promise").closest("li")).not.toHaveAttribute("data-done");
  });

  it("says what a locked chapter needs", () => {
    const { book } = open({ story: progress({ chapter: 3, level: 4, levelMet: false }) });
    expect(book).toHaveTextContent("Opens at level 6. You are level 4.");
    expect(within(book).queryByRole("button", { name: "Turn the page" })).not.toBeInTheDocument();
  });

  it("strikes the draft once a third is done", () => {
    const at = (have: number) => progress({ chapter: 5, level: 15, tasks: [{ id: "quests", have, need: 5 }, { id: "study", have: 0, need: 300 }] });
    const { world, book } = open({ story: at(2) });
    expect(book.querySelector("s")).toBeNull();
    world.set({ story: at(5) });
    expect(book.querySelector("s")).toHaveTextContent("did not open it again");
  });

  it("keeps the promise on page one, and the letter on the last", () => {
    const { world, book } = open({ promise: "a doctor", story: progress({ chapter: 7, level: 25 }) });
    fireEvent.change(within(book).getByLabelText(/A letter to who you were/), { target: { value: "Keep going." } });
    expect(world.engine.setLetter).toHaveBeenLastCalledWith("Keep going.");
    fireEvent.click(within(book).getByRole("button", { name: /The first page/ }));
    expect(book).toHaveTextContent("a doctor");
    expect(within(book).queryByRole("button", { name: "Change it" })).not.toBeInTheDocument();
  });

  it("starts the story from blank pages", () => {
    const { world, book } = open({ story: progress({ startedAt: null }) });
    fireEvent.click(within(book).getByRole("button", { name: "Open the book" }));
    expect(world.engine.beginStory).toHaveBeenCalled();
  });
});

describe("the pet's card", () => {
  it("offers what fits the pet's mood, by number, and closes after choosing", () => {
    const world = fake({ petCard: true });
    show(world);
    const card = screen.getByRole("group", { name: "Ember" });
    expect(within(card).getAllByRole("button").map((button) => button.textContent)).toEqual(["1Greet", "2Come with me", "3Sit here"]);
    press("2");
    expect(world.engine.tellPet).toHaveBeenCalledWith("follow");
    expect(world.engine.closePetCard).toHaveBeenCalled();
    world.set({ pet: { kind: "dragon", name: "Ember", mode: "follow", at: null, wear: [] } });
    fireEvent.click(screen.getByRole("button", { name: /Stay here/ }));
    expect(world.engine.tellPet).toHaveBeenLastCalledWith("sit");
    press("Escape");
    expect(world.engine.closePetCard).toHaveBeenCalledTimes(3);
  });
});

describe("places the world asks for", () => {
  it("opens the Market for the merchant and clears the request", () => {
    const world = fake();
    show(world);
    world.set({ panelRequest: "market" });
    expect(screen.getByRole("dialog", { name: "Market" })).toBeInTheDocument();
    expect(world.engine.clearPanelRequest).toHaveBeenCalled();
  });

  it("follows ?open=locker once and drops it", () => {
    window.history.replaceState(null, "", "/world?open=locker");
    show(fake());
    expect(screen.getByRole("dialog", { name: "Locker" })).toBeInTheDocument();
    expect(window.location.search).toBe("");
    window.history.replaceState(null, "", "/");
  });
});

describe("the camera", () => {
  const owner = () => fake({ story: progress({ owned: ["good:camera"] }) });

  it("is only there for someone who has one", () => {
    show(fake());
    press("p");
    expect(screen.queryByRole("group", { name: "Camera" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Camera" })).not.toBeInTheDocument();
  });

  it("clears the screen, takes a picture and hangs it behind the timer", async () => {
    URL.createObjectURL = vi.fn(() => "blob:picture");
    URL.revokeObjectURL = vi.fn();
    const sent = vi.fn(async (url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(url === "/api/user/focus-backgrounds" ? { background: { id: 41 } } : {}), { status: url === "/api/user/focus-backgrounds" ? 201 : 200 }));
    vi.stubGlobal("fetch", sent);
    const world = owner();
    show(world);
    press("p");
    expect(screen.queryByRole("navigation", { name: "World tools" })).not.toBeInTheDocument();
    press("Enter");
    await settle();
    expect(world.engine.takePhoto).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "Your picture" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hang it behind the timer" }));
    await settle();
    expect(sent.mock.calls.map((call) => call[0])).toEqual(["/api/user/focus-backgrounds", "/api/focus-backgrounds/preference"]);
    expect(JSON.parse(sent.mock.calls[1][1]!.body as string)).toEqual({ source: "custom", backgroundId: 41, viewport: "desktop" });
    expect(screen.getByText("It hangs behind your focus timer now.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("navigation", { name: "World tools" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("is put away with Escape", () => {
    const world = owner();
    show(world);
    press("p");
    press("Escape");
    expect(screen.queryByRole("group", { name: "Camera" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

import { describe, expect, it } from "vitest";
import { BAR_Y, TRUNK_X, routeConnector, treeBranches, wobble, type BranchCard } from "./connectors";

const card = (x: number, y: number, width = 420, height = 300) => ({ x, y, width, height });

describe("routeConnector", () => {
  it("joins cards side by side with one straight run across their title bars", () => {
    expect(routeConnector(card(0, 0), card(476, 0))).toEqual([{ x: 420, y: BAR_Y, length: 56, vertical: false, backwards: false }]);
  });
  it("steps down halfway between cards that do not line up, never diagonally", () => {
    const route = routeConnector(card(0, 0), card(476, 112));
    expect(route).toEqual([
      { x: 420, y: BAR_Y, length: 28, vertical: false, backwards: false },
      { x: 448, y: BAR_Y, length: 112, vertical: true, backwards: false },
      { x: 448, y: 112 + BAR_Y, length: 28, vertical: false, backwards: false },
    ]);
    expect(route.every((run) => run.length > 0)).toBe(true);
  });
  it("runs down the left side to the next turn below, and flows backwards towards a card on the left or above", () => {
    expect(routeConnector(card(0, 0), card(0, 400))).toEqual([{ x: TRUNK_X, y: 300, length: 100, vertical: true, backwards: false }]);
    const branch = routeConnector(card(100, 0), card(0, 400));
    expect(branch.map((run) => run.vertical)).toEqual([true, false, true]);
    expect(branch[1]).toMatchObject({ x: TRUNK_X, backwards: true });
    expect(routeConnector(card(600, 0), card(0, 0))[0]).toMatchObject({ x: 420, backwards: true });
    expect(routeConnector(card(0, 600), card(0, 0))[0]).toMatchObject({ vertical: true, backwards: true });
  });
});

describe("branches grown, not ruled (owner, Stage 6)", () => {
  const onlyAcrossAndDown = (route: ReturnType<typeof routeConnector>) => route.every((run) => run.length > 0 && Number.isFinite(run.x) && Number.isFinite(run.y));
  const ends = (route: ReturnType<typeof routeConnector>) => { const first = route[0]!; const last = route.at(-1)!; return { first, last }; };
  it("bends somewhere in the middle third of the gap, the same way every time for the same branch", () => {
    const a = routeConnector(card(0, 0), card(476, 112), "1:answer>1:topics");
    const b = routeConnector(card(0, 0), card(476, 112), "1:answer>1:topics");
    expect(a).toEqual(b);
    const bend = a[1]!.x;
    expect(bend).toBeGreaterThanOrEqual(420 + 56 * 0.35 - 1);
    expect(bend).toBeLessThanOrEqual(420 + 56 * 0.65 + 1);
    // Different branches bend at different places.
    const bends = new Set(["a", "b", "c", "d", "e", "f"].map((seed) => routeConnector(card(0, 0), card(476, 300), seed)[1]!.x));
    expect(bends.size).toBeGreaterThan(2);
    expect(onlyAcrossAndDown(a)).toBe(true);
  });
  it("gives a long straight run down the side one small step aside, and still meets both cards where the plain route does", () => {
    const plain = routeConnector(card(0, 0), card(0, 600));
    const grown = routeConnector(card(0, 0), card(0, 600), "7:q>8:q");
    expect(grown.length).toBe(5);
    expect(grown.map((run) => run.vertical)).toEqual([true, false, true, false, true]);
    const aside = grown[2]!.x - TRUNK_X;
    expect(Math.abs(aside)).toBeGreaterThanOrEqual(5);
    expect(Math.abs(aside)).toBeLessThanOrEqual(11);
    expect(ends(grown).first).toMatchObject({ x: TRUNK_X, y: 300 });
    expect(ends(grown).last.y + ends(grown).last.length).toBe(ends(plain).last.y + ends(plain).last.length);
    // A short one stays straight.
    expect(routeConnector(card(0, 0), card(0, 400), "short")).toEqual(routeConnector(card(0, 0), card(0, 400)));
    expect(wobble("x", 1)).toBeGreaterThanOrEqual(0);
    expect(wobble("x", 1)).toBeLessThan(1);
  });
});

describe("treeBranches", () => {
  const at = (key: string, kind: string, x: number, y: number, extra: Partial<BranchCard> = {}): BranchCard => ({ key, kind, rect: { x, y, width: 300, height: 100 }, ...extra });
  const pairs = (rows: BranchCard[][]) => treeBranches(rows, false).map((branch) => `${branch.key}:${branch.weight}`);
  it("grows each turn from its question: steps down from it, pages off their step, her reply across, each card from the one it follows", () => {
    // The Stage 6 live run's research turn: question, two steps with their pages, her answer and a topics card on the top line, and her
    // papers card wrapped onto the next line, under the answer. Its branch comes from the answer above it, not from the question.
    const row = [
      at("q", "question", 0, 0), at("s1", "step", 0, 160), at("p1", "source", 360, 160, { after: "s1" }), at("s2", "step", 0, 320), at("p2", "source", 360, 320, { after: "s2" }),
      at("a", "answer", 720, 0), at("topics", "card", 1080, 0), at("papers", "card", 720, 160), at("ask", "ask", 1080, 160),
    ];
    expect(pairs([row])).toEqual(["q>s1:branch", "s1>s2:trunk", "s1>p1:twig", "s2>p2:twig", "q>a:trunk", "a>topics:branch", "a>papers:branch", "papers>ask:branch"]);
    expect(pairs([row]).some((pair) => pair.startsWith("q>papers") || pair.startsWith("q>topics"))).toBe(false);
  });
  it("hangs a card that is neither beside nor under an earlier one from the earlier card nearest to it", () => {
    // Stage 6: an older layout put her papers card under the step pages, left of her answer; it hung from the topics card far to the right.
    const row = [at("q", "question", 0, 0), at("s1", "step", 0, 160), at("p1", "source", 360, 160, { after: "s1" }), at("a", "answer", 760, 0), at("topics", "card", 1200, 0), at("papers", "card", 400, 560)];
    expect(pairs([row])).toContain("a>papers:branch");
    expect(pairs([row]).some((pair) => pair.startsWith("topics>papers"))).toBe(false);
  });

  it("joins turns down the trunk from the foot of the turn above, and starts a new tree in a new column", () => {
    const first = [at("q1", "question", 0, 0), at("s1", "step", 0, 160), at("a1", "answer", 360, 0)];
    const second = [at("q2", "question", 0, 400), at("a2", "answer", 360, 400)];
    const elsewhere = [at("q3", "question", 3000, 0), at("a3", "answer", 3360, 0)];
    expect(pairs([first, second, elsewhere])).toEqual(["q1>s1:branch", "q1>a1:trunk", "q2>a2:trunk", "q3>a3:trunk", "s1>q2:trunk"]);
  });
  it("leaves out cards not placed yet, and marks the row she is writing in as active", () => {
    const row = [at("q", "question", 0, 0), at("a", "answer", 360, 0), at("later", "card", 720, 0, { provisional: true })];
    const live = treeBranches([row], true);
    expect(live.map((branch) => branch.key)).toEqual(["q>a"]);
    expect(live[0]!.active).toBe(true);
  });
});

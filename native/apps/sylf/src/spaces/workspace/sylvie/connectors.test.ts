import { describe, expect, it } from "vitest";
import { BAR_Y, TRUNK_X, routeConnector } from "./connectors";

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

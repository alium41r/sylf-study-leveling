// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clearTheView } from "@/lib/world/engine/framing";

const person = { x: 0, y: 0, z: 0 };
const eye = { x: 0, y: 2, z: 5 };

describe("companion clearance", () => {
  it("slides the companion out of the line of sight", () => {
    const companion = { x: 0.2, y: 0, z: 1 };
    for (let i = 0; i < 100; i++) clearTheView(companion, person, eye, 0.05);
    expect(companion.x).toBeCloseTo(1.8);
    expect(companion.z).toBeCloseTo(1);
  });

  it("leaves it alone when it is already to one side", () => {
    const companion = { x: -2.5, y: 0, z: 1 };
    clearTheView(companion, person, eye, 1);
    expect(companion).toEqual({ x: -2.5, y: 0, z: 1 });
  });
});

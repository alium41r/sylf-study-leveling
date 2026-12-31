/** The view from a desk, and the golden tree at each stage of its return. */
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { moodFor } from "@/lib/world/engine/chapter";
import { createDeskCamera } from "@/lib/world/play/deskCamera";
import type { InputState } from "@/lib/world/play/input";
import { goldenTree } from "@/lib/world/props/trees";

const input = (x = 0, y = 0) => ({ left: { x, y }, right: { x: 0, y: 0 }, lock: { x: 0, y: 0 } }) as unknown as InputState;
const options = { sensitivity: 1, invertY: false, reducedMotion: false };
const seat = { x: 4, y: 1, z: 6, yaw: 0 };
const walking = (camera: PerspectiveCamera) => {
  camera.position.set(0, 9, 20);
  camera.quaternion.identity();
};

describe("the view from a desk", () => {
  it("eases into the sitter's eyes and gives the lens back afterwards", () => {
    const camera = new PerspectiveCamera(55, 1.6, 0.1, 900);
    const view = createDeskCamera(camera);
    for (let i = 0; i < 60; i++) {
      walking(camera);
      view.update(1 / 60, seat, input(), options);
      if (i === 10) expect(view.blend).toBeLessThan(0.5);
    }
    expect(view.blend).toBe(1);
    expect(camera.position.distanceTo(new Vector3(4, 2.34, 6))).toBeLessThan(0.2);
    expect(camera.fov).toBeGreaterThan(60);
    for (let i = 0; i < 60; i++) {
      walking(camera);
      view.update(1 / 60, null, input(), options);
    }
    expect(view.blend).toBe(0);
    expect(camera.fov).toBe(55);
    expect(camera.position.y).toBe(9);
  });

  it("looks round, but not behind", () => {
    const camera = new PerspectiveCamera();
    const view = createDeskCamera(camera);
    walking(camera);
    view.update(1, seat, input(), { ...options, reducedMotion: true });
    const ahead = camera.getWorldDirection(new Vector3());
    expect(ahead.z).toBeLessThan(-0.9);
    view.update(1, seat, input(9000), { ...options, reducedMotion: true });
    expect(camera.getWorldDirection(new Vector3()).angleTo(ahead)).toBeLessThan(2);
  });
});

describe("the golden tree", () => {
  const cells = (bare: number) => goldenTree(bare).data.reduce((n, block) => n + (block ? 1 : 0), 0);
  it("fills in with every chapter but the dark one, and is never without leaves", () => {
    const sizes = [1, 2, 3, 4, 6, 7, 8].map((chapter) => cells(moodFor(chapter, true).tree.bare));
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    const bare = goldenTree(1);
    expect(bare.data.some((block) => block >= 69 && block <= 71)).toBe(true);
    expect(cells(moodFor(5, true).tree.bare)).toBeLessThan(sizes[3]);
  });
});

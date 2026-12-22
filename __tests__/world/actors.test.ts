import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createAvatar, type AvatarMotion } from "@/lib/world/actors/avatar";
import { createDragon, type DragonInput } from "@/lib/world/actors/dragon";
import { DEFAULT_LOOK, TUNIC_COLOURS, parseLook } from "@/lib/world/actors/looks";
import { seeded } from "@/lib/world/actors/rig";

const still: AvatarMotion = { speed: 0, vy: 0, grounded: true, turnRate: 0, accel: 0, gliding: false, sitting: false, landed: 0, gesture: null, reducedMotion: false };

const allFinite = (root: THREE.Object3D): boolean => {
  root.updateMatrixWorld(true);
  let ok = true;
  root.traverse((node) => {
    if (!node.matrixWorld.elements.every(Number.isFinite)) ok = false;
  });
  return ok;
};

describe("parseLook", () => {
  it("returns the sheet's outfit for junk", () => {
    for (const junk of [null, undefined, 4, "x", [], {}, { skin: "red", hairStyle: 9, tunic: NaN }, JSON.parse('{"__proto__":{"skin":1}}')]) {
      expect(parseLook(junk)).toEqual(DEFAULT_LOOK);
    }
  });

  it("keeps known values and replaces unknown ones field by field", () => {
    const look = parseLook({ tunic: TUNIC_COLOURS[2].value, hairStyle: 3, eyes: -1, extra: true });
    expect(look).toEqual({ ...DEFAULT_LOOK, tunic: TUNIC_COLOURS[2].value, hairStyle: 3 });
  });

  it("ignores inherited properties", () => {
    expect(parseLook(Object.create({ hairStyle: 2 }))).toEqual(DEFAULT_LOOK);
  });
});

describe("avatar", () => {
  it("stands about 1.9 m on its origin and draws with few calls", () => {
    const avatar = createAvatar({ ...DEFAULT_LOOK });
    avatar.update(1 / 60, still);
    const box = new THREE.Box3().setFromObject(avatar.group.children[0], true);
    expect(box.min.y).toBeGreaterThan(-0.01);
    let meshes = 0;
    avatar.group.traverseVisible((node) => {
      if (node instanceof THREE.Mesh) meshes++;
    });
    expect(meshes).toBeLessThanOrEqual(14);
    avatar.dispose();
  });

  it("never sinks its feet more than 3 cm while walking, running or turning", () => {
    const avatar = createAvatar({ ...DEFAULT_LOOK });
    const box = new THREE.Box3();
    let lowest = 0;
    for (const speed of [0.4, 1.6, 3.2, 4.8, 6.5]) {
      for (let frame = 0; frame < 150; frame++) {
        avatar.update(1 / 60, { ...still, speed, turnRate: Math.sin(frame / 20) * 3, accel: Math.sin(frame / 9) * 8 });
        lowest = Math.min(lowest, box.setFromObject(avatar.group, true).min.y);
      }
    }
    expect(lowest).toBeGreaterThan(-0.03);
    avatar.dispose();
  });

  it("stays finite through a long random input sequence", () => {
    const random = seeded(99);
    const avatar = createAvatar({ ...DEFAULT_LOOK });
    let motion = { ...still };
    for (let frame = 0; frame < 3000; frame++) {
      if (frame % 25 === 0) {
        motion = {
          speed: random() * 8, vy: random() * 30 - 15, grounded: random() > 0.35, turnRate: random() * 12 - 6, accel: random() * 40 - 20,
          gliding: random() > 0.8, sitting: random() > 0.85, landed: 0, gesture: random() > 0.8 ? "wave" : random() > 0.6 ? "place" : null, reducedMotion: random() > 0.8,
        };
      }
      avatar.update(random() * 0.12, { ...motion, landed: random() > 0.97 ? random() * 30 : 0 });
    }
    avatar.update(Number.NaN, still);
    avatar.update(1 / 60, { ...still, speed: Number.NaN, vy: Number.POSITIVE_INFINITY, turnRate: Number.NaN });
    expect(allFinite(avatar.group)).toBe(true);
    avatar.dispose();
  });
});

describe("dragon", () => {
  const input = (patch: Partial<DragonInput> = {}): DragonInput => ({
    target: { x: 0, y: 0, z: 0 }, targetVel: { x: 0, y: 0, z: 0 }, targetGliding: false, targetSitting: false, ground: () => 0, reducedMotion: false, ...patch,
  });

  it("keeps up with a running person without standing on them", () => {
    const dragon = createDragon();
    const target = { x: 0, y: 0, z: 0 };
    for (let frame = 0; frame < 1800; frame++) {
      const heading = frame / 240;
      const targetVel = { x: Math.cos(heading) * 6.5, y: 0, z: Math.sin(heading) * 6.5 };
      target.x += targetVel.x / 60;
      target.z += targetVel.z / 60;
      dragon.update(1 / 60, input({ target, targetVel }));
      const gap = Math.hypot(dragon.position.x - target.x, dragon.position.z - target.z);
      expect(gap).toBeLessThan(5);
      expect(gap).toBeGreaterThan(0.6);
    }
    dragon.dispose();
  });

  it("reappears beside a person who is suddenly far away", () => {
    const dragon = createDragon();
    dragon.update(1 / 60, input());
    const target = { x: 80, y: -12, z: 40 };
    dragon.update(1 / 60, input({ target, ground: () => -12 }));
    expect(dragon.position.distanceTo(new THREE.Vector3(80, -12, 40))).toBeLessThan(3);
    dragon.dispose();
  });

  it("floats with the person when there is no ground", () => {
    const dragon = createDragon();
    const target = { x: 0, y: 8, z: 0 };
    for (let frame = 0; frame < 600; frame++) {
      target.z -= 6 / 60;
      target.y -= 1 / 60;
      dragon.update(1 / 60, input({ target, targetVel: { x: 0, y: -1, z: -6 }, targetGliding: true, ground: () => null }));
    }
    expect(Math.abs(dragon.position.y - target.y)).toBeLessThan(1);
    expect(Math.hypot(dragon.position.x - target.x, dragon.position.z - target.z)).toBeLessThan(4);
    dragon.dispose();
  });

  it("stays finite through a long random input sequence", () => {
    const random = seeded(5);
    const dragon = createDragon();
    const target = { x: 0, y: 0, z: 0 };
    let next = input({ target });
    for (let frame = 0; frame < 6000; frame++) {
      if (frame % 90 === 0) {
        const busy = random() > 0.5;
        const floor = random() > 0.2 ? random() * 4 - 2 : null;
        next = input({
          target, targetVel: busy ? { x: random() * 12 - 6, y: random() * 8 - 4, z: random() * 12 - 6 } : { x: 0, y: 0, z: 0 },
          targetGliding: random() > 0.8, targetSitting: random() > 0.8, ground: () => floor, reducedMotion: random() > 0.8,
        });
        if (random() > 0.6) dragon.react((["greet", "joy", "curious", "sleep"] as const)[Math.floor(random() * 4)]);
      }
      target.x += next.targetVel.x / 60;
      target.z += next.targetVel.z / 60;
      dragon.update(random() * 0.1, next);
    }
    // Long idle: sit, curl up and sleep.
    for (let frame = 0; frame < 4000; frame++) dragon.update(1 / 60, input({ target }));
    dragon.update(1 / 60, input({ target: { x: Number.NaN, y: 0, z: 0 } }));
    expect(allFinite(dragon.group)).toBe(true);
    dragon.dispose();
  });
});

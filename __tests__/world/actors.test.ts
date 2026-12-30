import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createAvatar, type AvatarMotion } from "@/lib/world/actors/avatar";
import { createDragon, type DragonInput } from "@/lib/world/actors/dragon";
import { GLIDER_IDS } from "@/lib/world/actors/glider";
import { DEFAULT_LOOK, TUNIC_COLOURS, parseLook } from "@/lib/world/actors/looks";
import { PETS } from "@/lib/world/actors/pets";
import { seeded } from "@/lib/world/actors/rig";
import { createSylvie, type SylvieInput } from "@/lib/world/actors/sylvie";
import { TRAIL_IDS, createTrail } from "@/lib/world/actors/trail";
import { WEAR_IDS, wearMaterial, wearModel, wearPiece } from "@/lib/world/actors/wear";
import { WEARABLES } from "@/lib/world/market/catalog";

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

const meshesOf = (root: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  root.traverseVisible((node) => {
    if (node instanceof THREE.Mesh) found.push(node);
  });
  return found;
};
const triangles = (mesh: THREE.Mesh) => mesh.geometry.getAttribute("position").count / 3;

describe("sylvie", () => {
  const input: SylvieInput = { lookAt: null, speaking: false, mood: "calm", reducedMotion: false };
  const run = (sylvie: ReturnType<typeof createSylvie>, frames: number, patch: Partial<SylvieInput> = {}) => {
    for (let frame = 0; frame < frames; frame++) sylvie.update(1 / 60, { ...input, ...patch });
  };

  it("is three draws within budget, about 1.1 m and clear of the ground", () => {
    const sylvie = createSylvie();
    run(sylvie, 60);
    const meshes = meshesOf(sylvie.group);
    expect(meshes).toHaveLength(3);
    expect(meshes.reduce((sum, mesh) => sum + triangles(mesh), 0)).toBeLessThanOrEqual(2500);
    sylvie.group.updateMatrixWorld(true);
    // Only what is showing: the gathering cubes are hidden.
    const box = meshes.reduce((all, mesh) => all.union(new THREE.Box3().setFromObject(mesh, true)), new THREE.Box3());
    expect(box.min.y).toBeGreaterThan(0.2);
    expect(box.max.y - box.min.y).toBeGreaterThan(0.95);
    expect(box.max.y - box.min.y).toBeLessThan(1.25);
    sylvie.dispose();
  });

  it("turns head first and body after towards who she speaks with", () => {
    const sylvie = createSylvie();
    run(sylvie, 300, { lookAt: { x: 5, y: 1.6, z: 0 }, speaking: true });
    // Facing -z unturned, so looking along +x is a quarter turn to the right.
    expect(sylvie.group.children[0].children[0].rotation.y).toBeCloseTo(-Math.PI / 2, 1);
    sylvie.dispose();
  });

  it("vanishes, comes back, and stays finite through junk in every mood", () => {
    const sylvie = createSylvie();
    for (const reducedMotion of [false, true]) {
      sylvie.vanish();
      run(sylvie, 90, { reducedMotion });
      expect(meshesOf(sylvie.group)).toHaveLength(0);
      sylvie.appear();
      run(sylvie, 90, { reducedMotion });
      expect(meshesOf(sylvie.group)).toHaveLength(3);
    }
    for (const mood of ["calm", "glad", "worried", "sad"] as const) run(sylvie, 40, { mood, lookAt: { x: Number.NaN, y: 0, z: 0 } });
    sylvie.update(Number.NaN, input);
    expect(allFinite(sylvie.group)).toBe(true);
    sylvie.dispose();
  });
});

describe("clothes", () => {
  it("makes every piece as one mesh, with a model for the shop, and nothing for unknown ids", () => {
    const material = wearMaterial();
    for (const id of WEAR_IDS) {
      const piece = wearPiece(id, material);
      expect(piece, id).not.toBeNull();
      expect(triangles(piece!.mesh), id).toBeLessThanOrEqual(1500);
      expect(wearModel(id), id).not.toBeNull();
      piece!.mesh.geometry.dispose();
    }
    for (const junk of ["", "wear:crown", "__proto__", "toString"]) {
      expect(wearPiece(junk, material)).toBeNull();
      expect(wearModel(junk)).toBeNull();
    }
  });

  it("adds one draw a slot, takes things off again and ignores a wrong slot", () => {
    const avatar = createAvatar({ ...DEFAULT_LOOK });
    avatar.update(1 / 60, still);
    const bare = meshesOf(avatar.group).length;
    avatar.setWear({ head: "wear:hat-straw", neck: "wear:scarf-red", back: "wear:cape-dusk", glider: null, trail: null });
    avatar.update(1 / 60, still);
    expect(meshesOf(avatar.group)).toHaveLength(bare + 3);
    avatar.setWear({ head: "wear:scarf-red", neck: "wear:nothing", back: null, glider: null, trail: null });
    expect(meshesOf(avatar.group)).toHaveLength(bare);
    avatar.dispose();
  });

  it("keeps hair under every hat and hood, whatever the style", () => {
    for (const hairStyle of [0, 1, 2, 3] as const) {
      for (const head of ["wear:hat-wool", "wear:hat-cat", "wear:hat-straw", "wear:hood-keeper", "wear:hat-explorer", "wear:cap-scholar"]) {
        const avatar = createAvatar({ ...DEFAULT_LOOK, hairStyle });
        avatar.setWear({ head, neck: null, back: null, glider: null, trail: null });
        avatar.update(1 / 60, still);
        avatar.group.updateMatrixWorld(true);
        const hat = meshesOf(avatar.group).find((mesh) => mesh.name === head)!;
        const top = (mesh: THREE.Mesh) => new THREE.Box3().setFromObject(mesh, true).max.y;
        const hair = meshesOf(hat.parent!).filter((mesh) => mesh !== hat);
        for (const mesh of hair) expect(top(mesh), `${head} style ${hairStyle}`).toBeLessThan(top(hat));
        avatar.dispose();
      }
    }
  });

  it("stays above the ground standing, running and sitting", () => {
    const avatar = createAvatar({ ...DEFAULT_LOOK });
    for (const back of ["wear:cape-plain", "wear:cape-night", "wear:lantern-belt", "wear:satchel", "wear:pack-books", "wear:wings-paper"]) {
      avatar.setWear({ head: null, neck: null, back, glider: null, trail: null });
      for (const motion of [still, { ...still, speed: 6 }, { ...still, sitting: true }, { ...still, sitting: true, pose: "floor" as const }]) {
        for (let frame = 0; frame < 90; frame++) avatar.update(1 / 60, motion);
        avatar.group.updateMatrixWorld(true);
        const piece = meshesOf(avatar.group).find((mesh) => mesh.name === back)!;
        expect(new THREE.Box3().setFromObject(piece, true).min.y, back).toBeGreaterThan(-0.03);
      }
    }
    avatar.dispose();
  });
});

describe("pets", () => {
  const origin = { x: 0, y: 0, z: 0 };
  const away = { x: 40, y: 0, z: 40 };
  const input = (patch: Partial<DragonInput>): DragonInput => ({
    target: away, targetVel: origin, targetGliding: false, targetSitting: false, ground: () => 0, reducedMotion: false, ...patch,
  });
  const run = (pet: ReturnType<typeof createDragon>, seconds: number, next: DragonInput, each?: () => void) => {
    for (let frame = 0; frame < seconds * 30; frame++) {
      pet.update(1 / 30, next);
      each?.();
    }
  };
  const flat = (a: THREE.Vector3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

  it("has a dragon in the registry", () => {
    const pet = PETS.dragon.create();
    expect(PETS.dragon.defaultName).toBeTruthy();
    pet.dispose();
  });

  it("stays where it was told to sit, however far the person goes", () => {
    const pet = createDragon();
    run(pet, 120, input({ mode: "sit", spot: origin }), () => expect(flat(pet.position, origin)).toBeLessThan(0.3));
    run(pet, 20, input({ mode: "sit", spot: origin, target: { x: 200, y: 30, z: 0 }, targetGliding: true }));
    expect(flat(pet.position, origin)).toBeLessThan(0.3);
    pet.dispose();
  });

  it("walks to a new sitting spot", () => {
    const pet = createDragon();
    run(pet, 2, input({ mode: "sit", spot: origin }));
    run(pet, 8, input({ mode: "sit", spot: { x: 5, y: 0, z: 0 } }));
    expect(flat(pet.position, { x: 5, z: 0 })).toBeLessThan(0.3);
    pet.dispose();
  });

  it("lives round its home, never far and never off the edge", () => {
    const pet = createDragon();
    // An island 6 m square round the origin, smaller than the roaming circle.
    const ground = (x: number, z: number) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? 0 : null);
    let furthest = 0;
    run(pet, 600, input({ mode: "home", spot: origin, radius: 8, ground }), () => {
      expect(ground(pet.position.x, pet.position.z)).toBe(0);
      furthest = Math.max(furthest, flat(pet.position, origin));
    });
    expect(furthest).toBeGreaterThan(1);
    pet.dispose();
  });

  it("will not step down more than 0.6 m", () => {
    const pet = createDragon();
    const ground = (x: number) => (x < 2 ? 0 : -1);
    run(pet, 600, input({ mode: "home", spot: origin, radius: 6, ground }), () => expect(pet.position.x).toBeLessThan(2));
    pet.dispose();
  });

  it("naps on its bed", () => {
    const pet = createDragon();
    const bed = { x: 2, y: 0, z: 1 };
    let onBed = 0;
    run(pet, 600, input({ mode: "home", spot: origin, radius: 4, bed }), () => {
      if (flat(pet.position, bed) < 0.4 && pet.position.y > 0.05) onBed++;
    });
    expect(onBed).toBeGreaterThan(150);
    pet.dispose();
  });

  it("trots over once to greet a person who comes back, then carries on", () => {
    const pet = createDragon();
    run(pet, 2, input({ mode: "home", spot: origin, radius: 3 }));
    const person = { x: 5.5, y: 0, z: 0 };
    let closest = Infinity;
    run(pet, 6, input({ mode: "home", spot: origin, radius: 3, target: person }), () => (closest = Math.min(closest, flat(pet.position, person))));
    expect(closest).toBeLessThan(1.8);
    expect(closest).toBeGreaterThan(0.6);
    // Walking off and back within the minute does not set it off again.
    run(pet, 20, input({ mode: "home", spot: origin, radius: 3 }));
    const far = { x: pet.position.x + 6.5, y: 0, z: pet.position.z };
    closest = Infinity;
    run(pet, 2, input({ mode: "home", spot: origin, radius: 3, target: far }), () => (closest = Math.min(closest, flat(pet.position, far))));
    expect(closest).toBeGreaterThan(2.5);
    pet.dispose();
  });

  it("follows again when asked, and treats a missing spot as follow", () => {
    const pet = createDragon();
    run(pet, 2, input({ mode: "sit", spot: origin }));
    const person = { x: 10, y: 0, z: 0 };
    run(pet, 8, input({ mode: "follow", target: person }));
    expect(flat(pet.position, person)).toBeLessThan(3);
    run(pet, 1, input({ mode: "home", target: away }));
    expect(flat(pet.position, away)).toBeLessThan(4);
    pet.dispose();
  });

  it("puts on and takes off its things, ignoring unknown ids", () => {
    const pet = createDragon();
    pet.update(1 / 60, input({}));
    const bare = meshesOf(pet.group).length;
    pet.setWear({ scarf: "pet:scarf-pet", bell: "pet:bell", ribbon: "pet:ribbon-pet" });
    expect(meshesOf(pet.group)).toHaveLength(bare + 3);
    pet.setWear({ scarf: "pet:bell", bell: "toString", ribbon: null });
    expect(meshesOf(pet.group)).toHaveLength(bare);
    pet.dispose();
  });
});

describe("flight", () => {
  it("has a model for everything the catalogue lists, each in its own place", () => {
    const material = wearMaterial();
    for (const entry of WEARABLES) {
      expect(wearModel(entry.id), entry.id).not.toBeNull();
      const piece = wearPiece(entry.id, material);
      expect(piece?.slot ?? entry.slot, entry.id).toBe(entry.slot);
      expect(WEAR_IDS.includes(entry.id), entry.id).toBe(!["glider", "trail"].includes(entry.slot));
    }
    expect([...GLIDER_IDS, ...TRAIL_IDS].sort()).toEqual(WEARABLES.filter((entry) => entry.slot === "glider" || entry.slot === "trail").map((entry) => entry.id).sort());
  });

  it("swaps the glider's sails and goes back to the plain ones", () => {
    const avatar = createAvatar({ ...DEFAULT_LOOK });
    const gliding = { ...still, grounded: false, gliding: true };
    const sails = () => {
      for (let frame = 0; frame < 60; frame++) avatar.update(1 / 60, gliding);
      return meshesOf(avatar.group).map(triangles).reduce((sum, count) => sum + count, 0);
    };
    const plain = sails();
    const bare = { head: null, neck: null, back: null, trail: null };
    for (const glider of GLIDER_IDS) {
      avatar.setWear({ ...bare, glider });
      expect(sails(), glider).not.toBe(plain);
    }
    avatar.setWear({ ...bare, glider: null });
    expect(sails()).toBe(plain);
    avatar.dispose();
  });

  it("sheds a pooled trail behind a moving person, in one draw, and clears it", () => {
    for (const id of TRAIL_IDS) {
      const trail = createTrail(id);
      const at = { x: 0, y: 0, z: 0 };
      const state = { position: at, moving: true, gliding: false, reducedMotion: false };
      const mesh = () => trail.group.children[0] as THREE.InstancedMesh;
      trail.update(1 / 60, state);
      expect(mesh().visible, id).toBe(false);
      for (let frame = 0; frame < 600; frame++) {
        at.x += 0.1;
        trail.update(1 / 60, state);
      }
      expect(trail.group.children).toHaveLength(1);
      expect(mesh().count).toBe(110);
      expect(mesh().visible).toBe(true);
      expect(trail.group.position.lengthSq()).toBe(0);
      for (let frame = 0; frame < 300; frame++) trail.update(1 / 60, { ...state, moving: false });
      expect(mesh().visible).toBe(false);
      // Half as many under reduced motion.
      const shown = (reducedMotion: boolean) => {
        at.x += 10;
        for (let frame = 0; frame < 120; frame++) {
          at.x += 0.02;
          trail.update(1 / 60, { ...state, reducedMotion });
        }
        const array = mesh().instanceMatrix.array;
        let count = 0;
        for (let i = 0; i < 110; i++) if (array[i * 16] || array[i * 16 + 1] || array[i * 16 + 2]) count++;
        return count;
      };
      const full = shown(false);
      expect(shown(true)).toBeLessThan(full * 0.65);
      at.x = Number.NaN;
      trail.update(1 / 60, state);
      trail.update(Number.NaN, state);
      expect(Array.from(mesh().instanceMatrix.array).every(Number.isFinite)).toBe(true);
      trail.dispose();
    }
    const nothing = createTrail("wear:trail-nothing");
    nothing.update(1 / 60, { position: { x: 0, y: 0, z: 0 }, moving: true, gliding: false, reducedMotion: false });
    expect(nothing.group.children).toHaveLength(0);
    nothing.dispose();
  });
});

describe("desk pet", () => {
  it("lists four clips that fill the sheet end to end, in a small file", () => {
    const sheet = JSON.parse(readFileSync("public/world/desk-pet/dragon.json", "utf8")) as { cell: number; columns: number; clips: Record<string, { from: number; count: number }> };
    expect(sheet.cell).toBe(192);
    let next = 0;
    for (const [name, count] of [["sleep", 8], ["wake", 6], ["idle", 8], ["hop", 8]] as const) {
      expect(sheet.clips[name]).toMatchObject({ from: next, count });
      next += count;
    }
    expect(statSync("public/world/desk-pet/dragon.webp").size).toBeLessThan(250_000);
  });
});

/**
 * The person's animal. Told to follow, it goes where they go. At home it lives round its bed, or near the arrival stone, and
 * told to sit it stays exactly there, on whichever island that was. Away from the person it is only there when they are.
 */
import * as THREE from "three";
import { PETS, type PetInput, type PetWear } from "../actors/pets";
import type { IslandBuild, IslandId, Pet, PlacedProp, Vec3 } from "../contracts";
import { groundBelow, type Solids } from "../voxel/physics";
import { islandAt } from "./explore";

/** How far off it can be and still be worth drawing. */
const SEEN = 70;
const ROAM = 4;
const SLOTS: Readonly<Record<string, keyof PetWear>> = { "pet:scarf-pet": "scarf", "pet:bell": "bell", "pet:ribbon-pet": "ribbon" };

export function petWear(things: readonly string[]): PetWear {
  const wear: PetWear = {};
  for (const id of things) if (Object.hasOwn(SLOTS, id)) wear[SLOTS[id]] = id;
  return wear;
}

export interface CompanionWorld {
  solids: Solids;
  build(island: IslandId): IslandBuild | undefined;
  homeProps(): readonly PlacedProp[];
}
export interface CompanionFrame {
  pet: Pet;
  person: Vec3;
  velocity: Vec3;
  gliding: boolean;
  sitting: boolean;
  reducedMotion: boolean;
}

export type Companion = ReturnType<typeof createCompanion>;

export function createCompanion(scene: THREE.Scene, world: CompanionWorld, pet: Pet) {
  const actor = PETS[pet.kind].create();
  actor.setWear(petWear(pet.wear));
  scene.add(actor.group);
  /** The island whose ground it may walk on; null while it follows, when any ground will do. */
  let own: IslandId | null = null;
  const home: Vec3 = { x: 0, y: 0, z: 0 };
  const bed: Vec3 = { x: 0, y: 0, z: 0 };
  const where: Vec3 = { x: 0, y: 0, z: 0 };
  const ground = (x: number, z: number, fromY: number): number | null =>
    own !== null && islandAt({ x, y: fromY, z }) !== own ? null : groundBelow(world.solids, x, fromY, z, 30);
  const input: PetInput = { target: where, targetVel: where, targetGliding: false, targetSitting: false, ground, reducedMotion: false };
  const box = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };
  let there = true;

  /** Where its own day is spent, or null when it is following or its island is not made yet. */
  const spotOf = (told: Pet): Vec3 | null => {
    if (told.mode === "sit" && told.at) return world.build(told.at.island) ? told.at : null;
    const build = told.mode === "home" ? world.build("home") : undefined;
    if (!build) return null;
    const prop = world.homeProps().find((entry) => entry.kind === "pet-bed");
    if (prop) return Object.assign(bed, { x: prop.x, y: prop.y, z: prop.z });
    return Object.assign(home, { x: build.arrival.x, y: build.arrival.y, z: build.arrival.z });
  };

  return {
    position: actor.position,
    /** The island it is on, given where the person is. */
    island: (told: Pet, person: IslandId): IslandId => (told.mode === "follow" ? person : told.mode === "sit" && told.at ? told.at.island : "home"),
    /** In the world and drawn just now. */
    get present(): boolean {
      return there;
    },
    update(dt: number, frame: CompanionFrame): void {
      const { pet: told, person } = frame;
      const follows = told.mode === "follow";
      const spot = follows ? null : spotOf(told);
      there = follows || (spot !== null && Math.hypot(spot.x - person.x, spot.y - person.y, spot.z - person.z) < SEEN);
      actor.group.visible = there;
      if (!there) return;
      own = follows ? null : told.mode === "sit" && told.at ? told.at.island : "home";
      input.target = person;
      input.targetVel = frame.velocity;
      input.targetGliding = follows && frame.gliding;
      input.targetSitting = frame.sitting;
      input.reducedMotion = frame.reducedMotion;
      input.mode = told.mode;
      input.spot = spot ?? undefined;
      input.radius = ROAM;
      input.bed = told.mode === "home" && spot === bed ? bed : null;
      actor.update(dt, input);
    },
    /** Turns up at `at` as a follower, however far away it was. */
    bring(at: Vec3, reducedMotion: boolean): void {
      actor.position.set(1e4, 0, 1e4);
      own = null;
      input.target = at;
      input.targetVel = { x: 0, y: 0, z: 0 };
      input.targetGliding = input.targetSitting = false;
      input.mode = "follow";
      input.spot = undefined;
      input.bed = null;
      input.reducedMotion = reducedMotion;
      actor.update(1 / 60, input);
      actor.group.visible = there = true;
    },
    greet(): void {
      actor.react("greet");
    },
    wonder(): void {
      actor.react("curious");
    },
    setWear(things: readonly string[]): void {
      actor.setWear(petWear(things));
    },
    /** Its box, for placing a card beside it. */
    box() {
      const { x, y, z } = actor.position;
      box.x0 = x - 0.45;
      box.x1 = x + 0.45;
      box.y0 = y;
      box.y1 = y + 1;
      box.z0 = z - 0.45;
      box.z1 = z + 0.45;
      return box;
    },
    dispose(): void {
      actor.dispose();
    },
  };
}

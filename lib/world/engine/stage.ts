/**
 * Where scenes happen: Sylvie by the lamp under the golden tree, and the camera that leaves the person's shoulder to show
 * what is being said, then goes back.
 */
import * as THREE from "three";
import { createSylvie, type SylvieMood } from "../actors/sylvie";
import type { StoryScene, Vec3 } from "../contracts";
import { STORY_LAMP, STORY_SYLVIE } from "../gen/story-spots";

/** Where the person stands to be spoken to, and which way they face: toward Sylvie. */
export const LISTEN: Vec3 & { yaw: number } = { x: -4.6, y: 6, z: -19.4, yaw: -0.17 };
/** Which way they are turned when a scene ends: west, toward the bridge home, with open ground behind for the camera. */
export const HOMEWARD = Math.PI / 2;

/** The follow camera's field of view. A shot with a person in it uses a longer lens, so they keep their proportions. */
const WIDE = 55;
interface Shot { from: Vec3; at: Vec3; fov?: number }
/** The lamp and the book, close. Words cover the bottom of the screen, so each shot looks a little below its subject. */
const LAMP: Shot = { from: { x: -5.1, y: 7.6, z: -19.9 }, at: { x: STORY_LAMP.x, y: 6.35, z: STORY_LAMP.z + 0.3 } };
const BOOK: Shot = { from: { x: -4.7, y: 8, z: -19.9 }, at: { x: -3, y: 6.2, z: -21.3 } };
/** Well off to the south west: the person three quarters from behind, Sylvie beyond them turned their way. */
const BOTH: Shot = { from: { x: -9.6, y: 8.1, z: -15.6 }, at: { x: -4.4, y: 6.5, z: -20.6 }, fov: 33 };
const TREE: Shot = { from: { x: -4, y: 7.2, z: -12 }, at: { x: 0.2, y: 10.2, z: -23 } };
/** The whole tree with the plaza's lamps under it, to watch a finished chapter's change. */
const REVEAL: Shot = { from: { x: -7, y: 9, z: 3 }, at: { x: 0.5, y: 9.5, z: -20 } };
const REVEAL_SECONDS = 4.5;

function shotFor(scene: StoryScene): Shot {
  if (scene.kind === "arrival") {
    if (scene.index === 0) return LAMP;
    if (scene.line.by !== "sylvie") return BOOK;
  }
  // "Look up." ends chapter 1's promise and chapter 5's dark.
  return scene.line.text.includes("Look up") ? TREE : BOTH;
}

const EASE = 1.9;
const near = (a: Vec3, b: Vec3, reach: number): boolean => Math.abs(a.y - b.y) < 3 && Math.hypot(a.x - b.x, a.z - b.z) < reach;

export type Stage = ReturnType<typeof createStage>;

export function createStage(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const sylvie = createSylvie();
  sylvie.group.position.set(STORY_SYLVIE.x, STORY_SYLVIE.y, STORY_SYLVIE.z);
  scene.add(sylvie.group);
  let here = true;
  const from = new THREE.Vector3();
  const at = new THREE.Vector3();
  const wantFrom = new THREE.Vector3();
  const wantAt = new THREE.Vector3();
  const look = new THREE.Vector3();
  const ownFrom = new THREE.Vector3();
  const ownAt = new THREE.Vector3();
  /** 0 is the person's own view, 1 is the scene's. */
  let weight = 0;
  let lens = WIDE;
  const ear: Vec3 = { x: 0, y: 0, z: 0 };
  const input = { lookAt: null as Vec3 | null, speaking: false, mood: "calm" as SylvieMood, reducedMotion: false };
  /** Long enough for her to finish going before she stops being drawn. */
  let leaving = 0;
  /** How much longer the camera holds on the whole tree. */
  let revealing = 0;

  return {
    position: sylvie.position,
    /** Whether she is in the world at all: not before the arrival reaches her line. */
    show(present: boolean, atOnce = false): void {
      if (present === here && !atOnce) return;
      here = present;
      leaving = present || atOnce ? 0 : 1.2;
      if (atOnce) sylvie.group.visible = present;
      else {
        sylvie.group.visible = true;
        if (present) sylvie.appear();
        else sylvie.vanish();
      }
    },
    reveal(): void {
      revealing = REVEAL_SECONDS;
    },
    get present(): boolean {
      return here;
    },
    /** True while the camera is anywhere but the person's own. */
    get framing(): boolean {
      return weight > 0;
    },
    update(dt: number, person: Vec3, told: StoryScene | null, mood: SylvieMood, reducedMotion: boolean): void {
      // Too far off to be seen, she costs nothing.
      const close = near(person, sylvie.position, 70);
      leaving = Math.max(0, leaving - dt);
      sylvie.group.visible = close && (here || leaving > 0);
      if (!sylvie.group.visible) return;
      ear.x = person.x;
      ear.y = person.y + 1.5;
      ear.z = person.z;
      input.lookAt = told || near(person, sylvie.position, 6) ? ear : null;
      input.speaking = told?.line.by === "sylvie";
      input.mood = mood;
      input.reducedMotion = reducedMotion;
      sylvie.update(dt, input);
    },
    /**
     * Call after the follow camera has placed itself: eases from there to the scene's shot, or back again. With reduced motion
     * each shot is a cut.
     */
    direct(dt: number, told: StoryScene | null, reducedMotion: boolean): void {
      // A scene left early takes its look at the tree with it.
      if (!told) revealing = 0;
      if (!told && weight === 0) return;
      ownFrom.copy(camera.position);
      camera.getWorldDirection(ownAt).multiplyScalar(5).add(ownFrom);
      if (told) {
        const shot = revealing > 0 ? REVEAL : shotFor(told);
        revealing = Math.max(0, revealing - dt);
        wantFrom.set(shot.from.x, shot.from.y, shot.from.z);
        wantAt.set(shot.at.x, shot.at.y, shot.at.z);
        // Starting out, the scene's own point is already there, so the only movement is leaving the shoulder.
        if (weight === 0) {
          from.copy(wantFrom);
          at.copy(wantAt);
          lens = shot.fov ?? WIDE;
        }
        const k = reducedMotion ? 1 : 1 - Math.exp(-dt * EASE);
        from.lerp(wantFrom, k);
        at.lerp(wantAt, k);
        lens += ((shot.fov ?? WIDE) - lens) * k;
      }
      const goal = told ? 1 : 0;
      weight = reducedMotion ? goal : weight + (goal - weight) * (1 - Math.exp(-dt * EASE));
      if (!told && weight < 0.004) weight = 0;
      if (weight === 0) return;
      camera.position.lerpVectors(ownFrom, from, weight);
      camera.lookAt(look.lerpVectors(ownAt, at, weight));
      camera.fov = WIDE + (lens - WIDE) * weight;
      camera.updateProjectionMatrix();
    },
    dispose(): void {
      sylvie.dispose();
    },
  };
}

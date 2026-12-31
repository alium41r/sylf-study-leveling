/** Friends standing, walking and studying in the world. What arrives here has already been checked by `company/protocol.ts`. */
import * as THREE from "three";
import { createAvatar, type AvatarActor, type AvatarMotion } from "../actors/avatar";
import { createDeskLight, createNametag, tagColours, type TagColours } from "../actors/nametag";
import type { Companion, CompanionInfo, CompanyMove, CompanyState } from "../company/types";
import type { Interactable, Vec3 } from "../contracts";

/** Bodies drawn at once. The nearest ones are, and everyone is still listed. */
export const BODIES = 12;
/** Farther than this in one step is a journey, not a walk. */
const JUMP = 5;
const SEEN = 70;

interface Body {
  avatar: AvatarActor;
  tag: ReturnType<typeof createNametag>;
  light: ReturnType<typeof createDeskLight> | null;
  motion: AvatarMotion;
  look: string;
  wear: string;
  waving: boolean;
}
interface Friend {
  id: number;
  name: string;
  state: CompanyState;
  /** Where they are drawn, on the way to where they are. */
  at: THREE.Vector3;
  yaw: number;
  placed: boolean;
  body: Body | null;
}

const turnTo = (from: number, to: number, k: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

export function createCompany(scene: THREE.Scene) {
  const friends = new Map<number, Friend>();
  const spot: Interactable = { id: "friend", kind: "friend", x: 0, y: -999, z: 0, radius: 2, prompt: "" };
  let colours: TagColours | null = null;
  let sinceColours = 0;
  let nearest: Friend | null = null;

  /** Their own island is not this person's, so someone at home is listed but not seen. */
  const visible = (friend: Friend): boolean => friend.state.island !== "home";
  const shed = (friend: Friend): void => {
    if (!friend.body) return;
    friend.body.avatar.dispose();
    friend.body.tag.dispose();
    friend.body.light?.dispose();
    friend.body = null;
  };
  const embody = (friend: Friend): Body => {
    const avatar = createAvatar(friend.state.look);
    avatar.setWear(friend.state.wear);
    const tag = createNametag(friend.name);
    scene.add(avatar.group, tag.sprite);
    return (friend.body = {
      avatar, tag, light: null, waving: false,
      look: JSON.stringify(friend.state.look),
      wear: JSON.stringify(friend.state.wear),
      motion: { speed: 0, vy: 0, grounded: true, turnRate: 0, accel: 0, gliding: false, sitting: false, landed: 0, gesture: null, reducedMotion: false },
    });
  };
  const place = (friend: Friend): void => {
    const { seat, move } = friend.state;
    const to = seat?.spot ?? move;
    friend.at.set(to.x, to.y, to.z);
    friend.yaw = to.yaw;
    friend.placed = true;
  };

  return {
    /** Whoever can be waved at, moved to where they are. Null when nobody is close. */
    near(person: Vec3): Interactable | null {
      nearest = null;
      let best = spot.radius;
      for (const friend of friends.values()) {
        if (!friend.body || Math.abs(friend.at.y - person.y) > 2) continue;
        const away = Math.hypot(friend.at.x - person.x, friend.at.z - person.z);
        if (away > best) continue;
        best = away;
        nearest = friend;
      }
      if (!nearest) return null;
      spot.id = `friend-${nearest.id}`;
      spot.prompt = `Wave to ${nearest.name}`;
      spot.x = nearest.at.x;
      spot.y = person.y;
      spot.z = nearest.at.z;
      return spot;
    },
    get list(): CompanionInfo[] {
      return [...friends.values()].map(({ id, name, state }) => ({ id, name, island: state.island, seated: !!state.seat, study: state.study }));
    },
    get(id: number): { name: string; state: CompanyState } | null {
      return friends.get(id) ?? null;
    },
    /** Seats friends are in, by id. Seats at home belong to different islands and never clash. */
    taken(): Set<string> {
      const seats = new Set<string>();
      for (const { state } of friends.values()) if (state.seat && state.island !== "home") seats.add(state.seat.id);
      return seats;
    },
    set(list: readonly Companion[]): void {
      const here = new Set(list.map(({ id }) => id));
      for (const [id, friend] of friends) {
        if (here.has(id)) continue;
        shed(friend);
        friends.delete(id);
      }
      for (const { id, name, state } of list) {
        const known = friends.get(id);
        if (!known) {
          friends.set(id, { id, name, state, at: new THREE.Vector3(), yaw: 0, placed: false, body: null });
          continue;
        }
        // Sitting down, standing up and changing island are not walked.
        const moved = known.state.island !== state.island || known.state.seat?.id !== state.seat?.id;
        known.state = state;
        if (moved) known.placed = false;
      }
    },
    move(id: number, move: CompanyMove): void {
      const friend = friends.get(id);
      if (friend) friend.state = { ...friend.state, move };
    },
    wave(id: number): void {
      const body = friends.get(id)?.body;
      if (body) body.waving = true;
    },
    /** True while anything is there to be drawn. */
    update(dt: number, camera: THREE.Camera, reducedMotion: boolean, now: number, seated = false): boolean {
      if (!friends.size) return false;
      if (!colours || (sinceColours += dt) > 2) {
        sinceColours = 0;
        colours = tagColours();
      }
      const wanted = [...friends.values()].filter(visible);
      if (wanted.length > BODIES) {
        const far = (friend: Friend): number => Math.hypot(friend.state.move.x - camera.position.x, friend.state.move.y - camera.position.y, friend.state.move.z - camera.position.z);
        wanted.sort((a, b) => far(a) - far(b));
      }
      const drawn = new Set(wanted.slice(0, BODIES));
      for (const friend of friends.values()) if (!drawn.has(friend)) shed(friend);

      for (const friend of drawn) {
        const { state } = friend;
        const seat = state.seat?.spot ?? null;
        const to = seat ?? state.move;
        if (!friend.placed || Math.hypot(to.x - friend.at.x, to.y - friend.at.y, to.z - friend.at.z) > JUMP) place(friend);
        const k = 1 - Math.exp(-dt * 9);
        friend.at.x += (to.x - friend.at.x) * k;
        friend.at.y += (to.y - friend.at.y) * k;
        friend.at.z += (to.z - friend.at.z) * k;
        friend.yaw = turnTo(friend.yaw, to.yaw, k);

        const body = friend.body ?? embody(friend);
        const look = JSON.stringify(state.look);
        if (look !== body.look) {
          body.look = look;
          body.avatar.setLook(state.look);
        }
        const wear = JSON.stringify(state.wear);
        if (wear !== body.wear) {
          body.wear = wear;
          body.avatar.setWear(state.wear);
        }
        const { motion, avatar, tag } = body;
        motion.sitting = !!seat;
        motion.pose = seat?.pose;
        motion.speed = seat ? 0 : state.move.speed;
        motion.vy = seat ? 0 : state.move.vy;
        motion.grounded = !!seat || state.move.grounded;
        motion.gliding = !seat && state.move.gliding;
        motion.gesture = body.waving ? "wave" : null;
        motion.reducedMotion = reducedMotion;
        body.waving = false;
        avatar.group.position.copy(friend.at);
        avatar.group.rotation.y = friend.yaw;
        const away = camera.position.distanceTo(friend.at);
        avatar.group.visible = away < SEEN;
        if (dt > 0 && avatar.group.visible) avatar.update(dt, motion);

        tag.write(state.study, now, colours);
        tag.sprite.position.set(friend.at.x, friend.at.y + (seat ? (seat.pose === "floor" ? 1.32 : 1.6) : 2.1), friend.at.z);
        tag.fit(away);

        if (seat && state.study) {
          if (!body.light) {
            body.light = createDeskLight();
            scene.add(body.light.group);
          }
          const ahead = seat.pose === "floor" ? 0.6 : 0.72;
          body.light.group.position.set(seat.x - Math.sin(seat.yaw) * ahead, seat.y + (seat.pose === "floor" ? 0.45 : 0.78), seat.z - Math.cos(seat.yaw) * ahead);
          body.light.group.rotation.y = seat.yaw;
          // Across the same table it would hang in front of their face, and the clock over their head says the same.
          body.light.group.visible = away < 40 && !(seated && away < 3.2);
          body.light.write(state.study, now, colours);
          body.light.update(dt, reducedMotion, now);
        } else if (body.light) {
          body.light.dispose();
          body.light = null;
        }
      }
      return drawn.size > 0;
    },
    dispose(): void {
      for (const friend of friends.values()) shed(friend);
      friends.clear();
    },
  };
}
export type Company = ReturnType<typeof createCompany>;

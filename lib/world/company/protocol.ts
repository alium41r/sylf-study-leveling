/**
 * Readers for what arrives from another browser. All of it is hostile: a reader answers null, or a fresh object holding
 * only what it checked. Who sent it is never read from here, the channel's topic says that.
 */
import { parseLook } from "../actors/looks";
import { ISLAND_NAMES, type IslandId, type SeatSpot, type Wear, type WearSlot } from "../contracts";
import { WEARABLES } from "../market/catalog";
import type { CompanyMove, CompanyState, CompanyStudy } from "./types";

const HOUR = 3_600_000;
const SEAT_ID = /^[A-Za-z0-9_:.-]{1,80}$/;

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const angle = (value: number): number => Math.atan2(Math.sin(value), Math.cos(value));

/** The bounds of the world, so that nobody can be drawn somewhere absurd. */
function place(raw: Raw): { x: number; y: number; z: number; yaw: number } | null {
  const { x, y, z, yaw } = raw;
  if (!isNumber(x) || !isNumber(y) || !isNumber(z) || !isNumber(yaw)) return null;
  return { x: clamp(x, -400, 400), y: clamp(y, -120, 200), z: clamp(z, -400, 400), yaw: angle(yaw) };
}

export function readMove(raw: unknown): CompanyMove | null {
  if (!isRecord(raw)) return null;
  const at = place(raw);
  const { speed, vy, grounded, gliding } = raw;
  if (!at || !isNumber(speed) || !isNumber(vy) || typeof grounded !== "boolean" || typeof gliding !== "boolean") return null;
  return { ...at, speed: clamp(speed, 0, 20), vy: clamp(vy, -60, 60), grounded, gliding };
}

function readSeat(raw: unknown): CompanyState["seat"] {
  if (!isRecord(raw) || typeof raw.id !== "string" || !SEAT_ID.test(raw.id) || !isRecord(raw.spot)) return null;
  const at = place(raw.spot);
  if (!at) return null;
  const pose = raw.spot.pose;
  const spot: SeatSpot = pose === "chair" || pose === "floor" ? { ...at, pose } : at;
  return { id: raw.id, spot };
}

/** Catalogue items, each in its own slot. The same rule as a saved island's (doc.ts). */
function readWear(raw: unknown): Wear {
  const source = isRecord(raw) ? raw : {};
  const worn = (slot: WearSlot) => WEARABLES.find((entry) => entry.slot === slot && entry.id === source[slot])?.id ?? null;
  return { head: worn("head"), neck: worn("neck"), back: worn("back"), glider: worn("glider"), trail: worn("trail") };
}

function readStudy(raw: unknown, now: number): CompanyStudy | null {
  if (!isRecord(raw)) return null;
  const { phase, paused, seconds, at } = raw;
  if ((phase !== "focus" && phase !== "break") || typeof paused !== "boolean" || !isNumber(seconds) || !isNumber(at)) return null;
  // A clock left over from yesterday would count up forever.
  if (at < now - 12 * HOUR) return null;
  return { phase, paused, seconds: clamp(seconds, 0, (12 * HOUR) / 1000), at: at > now + 5000 ? now : at };
}

export function readState(raw: unknown, now = Date.now()): CompanyState | null {
  if (!isRecord(raw)) return null;
  const { island } = raw;
  const move = readMove(raw.move);
  if (typeof island !== "string" || !Object.hasOwn(ISLAND_NAMES, island) || !move) return null;
  return { island: island as IslandId, move, seat: readSeat(raw.seat), look: parseLook(raw.look), wear: readWear(raw.wear), study: readStudy(raw.study, now) };
}

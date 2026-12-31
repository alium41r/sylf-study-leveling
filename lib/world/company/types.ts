/**
 * Friends in the world: what one person tells their friends about where they are, and what the world does with it.
 * No three.js, no React, no network. Everything that arrives from another browser is read through `protocol.ts`.
 */
import type { AvatarLook, IslandId, SeatSpot, Wear } from "../contracts";

/** A friend's study clock, as of `at`. While it runs, more seconds are added from there. */
export interface CompanyStudy {
  phase: "focus" | "break";
  paused: boolean;
  /** Focus seconds of this session at the moment `at`. */
  seconds: number;
  /** Epoch milliseconds. */
  at: number;
}

/** Changes many times a second while someone walks. */
export interface CompanyMove {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  vy: number;
  grounded: boolean;
  gliding: boolean;
}

/** Changes now and then, and is given to anyone who arrives later. */
export interface CompanyState {
  island: IslandId;
  move: CompanyMove;
  /** The seat they are in: its interactable's id, and exactly where they sit. */
  seat: { id: string; spot: SeatSpot } | null;
  look: AvatarLook;
  wear: Wear;
  study: CompanyStudy | null;
}

/** One friend who is in the world now. Id and name come from the server, never from the friend's browser. */
export interface Companion {
  id: number;
  name: string;
  state: CompanyState;
}

/** What the interface lists. */
export interface CompanionInfo {
  id: number;
  name: string;
  island: IslandId;
  seated: boolean;
  study: CompanyStudy | null;
}

/** "off": this copy of Sylf has no live connection. "alone": connected, and no friend is here. */
export type CompanyStatus = "off" | "connecting" | "connected" | "reconnecting";

/** Focus seconds to show at `now`. */
export function studySeconds(study: CompanyStudy, now: number): number {
  const live = study.paused || study.phase !== "focus" ? 0 : Math.max(0, now - study.at) / 1000;
  return Math.max(0, Math.floor(study.seconds + live));
}

/** 0:42, 12:05, 1:02:09. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number): string => String(n).padStart(2, "0");
  const hours = Math.floor(s / 3600);
  return hours ? `${hours}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

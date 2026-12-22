/** Whether this device and window can open Sylf World. Pure, so the decision is easy to test. */
export type WorldAccess = "ok" | "mobile" | "small" | "no-webgl";

export const MIN_WIDTH = 960;
export const MIN_HEIGHT = 560;

interface DeviceFacts {
  width: number;
  height: number;
  /** Touch is the only pointer: no mouse or trackpad. */
  coarseOnly: boolean;
  /** The browser identifies itself as a phone. */
  mobileUa: boolean;
  webgl2: boolean;
}

export function worldAccess({ width, height, coarseOnly, mobileUa, webgl2 }: DeviceFacts): WorldAccess {
  if (mobileUa || coarseOnly) return "mobile";
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return "small";
  return webgl2 ? "ok" : "no-webgl";
}

export const isPhoneAgent = (userAgent: string): boolean => /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(userAgent);

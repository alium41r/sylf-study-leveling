import { describe, expect, it } from "vitest";
import {
  SUPER_SIMPLE_ATTRIBUTE,
  SUPER_SIMPLE_BOOT_SCRIPT,
  SUPER_SIMPLE_STORAGE_KEY,
  isSimpleDestination,
  parseSuperSimple,
  serializeSuperSimple,
  simpleDestinationsFor,
} from "@/lib/super-simple";

describe("parse/serialize", () => {
  it("accepts only 1, true and on", () => {
    for (const on of ["1", "true", "on", "ON", " True "]) expect(parseSuperSimple(on)).toBe(true);
    for (const off of ["0", "false", "off", "", "yes", null, undefined]) expect(parseSuperSimple(off)).toBe(false);
  });
  it("round-trips", () => {
    expect(serializeSuperSimple(true)).toBe("1");
    expect(serializeSuperSimple(false)).toBe("0");
    expect(parseSuperSimple(serializeSuperSimple(true))).toBe(true);
    expect(parseSuperSimple(serializeSuperSimple(false))).toBe(false);
  });
});

describe("destinations", () => {
  it("knows which destinations are simple", () => {
    expect(isSimpleDestination("today")).toBe(true);
    expect(isSimpleDestination("sylvie")).toBe(true);
    expect(isSimpleDestination("calendar")).toBe(false);
    expect(isSimpleDestination("market")).toBe(false);
  });
  it("keeps the normal per-Space order, minus hidden destinations", () => {
    const opts = { world: true, resources: true, isAdmin: true };
    expect(simpleDestinationsFor("home", opts).map((d) => d.id)).toEqual(["today", "objectives", "timer", "social"]);
    expect(simpleDestinationsFor("workspace", opts).map((d) => d.id)).toEqual(["notes", "sylvie"]);
  });
  it("leaves Sylf World empty while it is switched off, as in normal mode", () => {
    expect(simpleDestinationsFor("world", { world: false })).toEqual([]);
    expect(simpleDestinationsFor("world", { world: true, game: true })).toEqual([]);
  });
  it("never includes resources, locker, shop or calendar", () => {
    const opts = { world: true, resources: true, isAdmin: true };
    const ids = (["home", "workspace", "world"] as const).flatMap((space) => simpleDestinationsFor(space, opts).map((d) => d.id));
    for (const hidden of ["resources", "locker", "market", "calendar"]) expect(ids).not.toContain(hidden);
  });
});

describe("boot script", () => {
  it("references the storage key and attribute and runs", () => {
    expect(SUPER_SIMPLE_BOOT_SCRIPT).toContain(SUPER_SIMPLE_STORAGE_KEY);
    expect(SUPER_SIMPLE_BOOT_SCRIPT).toContain(SUPER_SIMPLE_ATTRIBUTE);
    expect(() => new Function(SUPER_SIMPLE_BOOT_SCRIPT)).not.toThrow();
  });
});

import { describe, expect, it } from "vitest";
import { rememberVisitChat, visitChat } from "@/lib/ai/sylvie/visit-chat";

const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
};

describe("Sylvie's chat for this visit", () => {
  it("returns this visit's chat on the same day, and none the next day or after a new chat", () => {
    const storage = memory();
    const morning = new Date(2026, 11, 12, 9);
    expect(visitChat(morning, storage)).toBeNull();
    rememberVisitChat(42, morning, storage);
    expect(visitChat(new Date(2026, 11, 12, 23), storage)).toBe(42);
    expect(visitChat(new Date(2026, 11, 13, 8), storage)).toBeNull();
    rememberVisitChat(null, morning, storage);
    expect(visitChat(morning, storage)).toBeNull();
  });
});

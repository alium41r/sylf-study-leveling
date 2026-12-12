import { describe, expect, it } from "vitest";
import { formatFocusMinutes } from "@/app/dashboard/components/DashboardScreen";

describe("formatFocusMinutes", () => {
  it.each([
    [undefined, "0m"],
    [null, "0m"],
    [0, "0m"],
    [45, "45m"],
    [59, "59m"],
    [60, "1h 0m"],
    [134, "2h 14m"],
    [1302 * 60 + 52, "1302h 52m"],
    [-5, "0m"],
  ])("formats %p as %s", (minutes, expected) => {
    expect(formatFocusMinutes(minutes as number | undefined)).toBe(expected);
  });
});

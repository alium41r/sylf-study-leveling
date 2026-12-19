import { describe, expect, it } from "vitest";
import { bestWindow, formatHour, formatWindow, hourlyFocus, inWindow } from "@/app/settings/stats/components/study-clock";

const sum = (hours: number[]) => hours.reduce((a, b) => a + b, 0);

describe("study clock", () => {
  it("spreads a session across the hours it spans in the account timezone", () => {
    // 10:30Z in Karachi (UTC+5) is 15:30 local; 90 minutes ends at 17:00.
    const hours = hourlyFocus([{ startedAt: "2026-10-16T10:30:00Z", durationSeconds: 5400 }], "Asia/Karachi");
    expect(hours[15]).toBe(1800);
    expect(hours[16]).toBe(3600);
    expect(sum(hours)).toBe(5400);
  });

  it("carries a session across midnight into the next day's early hours", () => {
    const hours = hourlyFocus([{ startedAt: "2026-10-16T22:45:00Z", durationSeconds: 3600 }], "UTC");
    expect(hours[22]).toBe(900);
    expect(hours[23]).toBe(2700);
    const crossing = hourlyFocus([{ startedAt: "2026-10-16T23:30:00Z", durationSeconds: 3600 }], "UTC");
    expect(crossing[23]).toBe(1800);
    expect(crossing[0]).toBe(1800);
  });

  it("stays correct over a DST change and with half-hour offsets", () => {
    // US spring-forward 2026-03-08: 01:30 EST then 03:30 EDT. 2h of focus from 06:30Z.
    const dst = hourlyFocus([{ startedAt: "2026-03-08T06:30:00Z", durationSeconds: 7200 }], "America/New_York");
    expect(sum(dst)).toBe(7200);
    expect(dst[1]).toBe(1800);
    expect(dst[3]).toBe(3600);
    expect(dst[4]).toBe(1800);
    const india = hourlyFocus([{ startedAt: "2026-10-16T00:00:00Z", durationSeconds: 3600 }], "Asia/Kolkata");
    expect(india[5]).toBe(1800);
    expect(india[6]).toBe(1800);
  });

  it("ignores sessions before the cut-off date and invalid data", () => {
    const hours = hourlyFocus(
      [
        { startedAt: "2026-10-01T10:00:00Z", durationSeconds: 600 },
        { startedAt: "bad", durationSeconds: 600 },
        { startedAt: "2026-10-16T10:00:00Z", durationSeconds: 0 },
      ],
      "UTC",
      "2026-10-10"
    );
    expect(sum(hours)).toBe(0);
  });

  it("finds the best window, wrapping past midnight", () => {
    const hours = new Array<number>(24).fill(0);
    hours[23] = 600;
    hours[0] = 900;
    hours[1] = 300;
    hours[12] = 1000;
    const best = bestWindow(hours);
    expect(best).toEqual({ start: 23, end: 2, seconds: 1800 });
    expect(inWindow(0, best)).toBe(true);
    expect(inWindow(2, best)).toBe(false);
    expect(bestWindow(new Array<number>(24).fill(0))).toBeNull();
  });

  it("formats hours for the locale", () => {
    expect(formatHour(18, "en-US")).toMatch(/6\s?PM/);
    expect(formatHour(18, "de-DE")).toMatch(/18/);
    expect(formatWindow({ start: 18, end: 21 }, "de-DE")).toMatch(/18.*21/);
  });
});

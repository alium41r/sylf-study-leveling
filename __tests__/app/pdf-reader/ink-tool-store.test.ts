import { describe, expect, it } from "vitest";
import { DEFAULT_QUICK, READER_START, startingTool } from "@/app/components/pdf-reader/ink-tool-store";

describe("startingTool", () => {
  it("opens with the highlighter in a highlighter colour even when the kept colour was a pen's", () => {
    const tool = startingTool({ color: "#1f2a44", width: 4.6 });
    expect(tool.tool).toBe("highlighter");
    expect(tool.color).toBe(DEFAULT_QUICK.highlighter[0]);
    expect(tool.width).toBe(4.6);
  });

  it("keeps a kept highlighter colour that its set offers", () => {
    expect(startingTool({ color: DEFAULT_QUICK.highlighter[1] }).color).toBe(DEFAULT_QUICK.highlighter[1]);
  });

  it("falls back to the start tool for nothing kept or a damaged store", () => {
    expect(startingTool({})).toEqual(READER_START);
    expect(startingTool({ color: "navy", width: 999 } as never).color).toBe(DEFAULT_QUICK.highlighter[0]);
  });
});

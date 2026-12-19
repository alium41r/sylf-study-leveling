import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// Lightning CSS (the Next build) collapses `backdrop-filter: X; -webkit-backdrop-filter: X` to the -webkit- line alone,
// which Chrome ignores, so the blur never renders. The standard property on its own compiles to both.

const ROOT = process.cwd();

// Fixed on the `hub-redesign` branch. Empty this list once that branch is merged.
const FIXED_ELSEWHERE = new Set([
  "app/components/ConfirmationModal.module.css",
  "app/components/SettingsPanel.module.css",
]);

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

/** Line numbers of every standard `backdrop-filter` followed by a -webkit- one in the same block. */
function collapsedPairs(css: string): number[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  return [...source.matchAll(/(?<![\w-])backdrop-filter\s*:[^{}]*?-webkit-backdrop-filter\s*:/gi)].map(
    (match) => source.slice(0, match.index).split("\n").length,
  );
}

describe("backdrop-filter declarations", () => {
  it("recognizes only the order that loses the standard property", () => {
    expect(collapsedPairs("a {\n  backdrop-filter: blur(2px);\n  color: red;\n  -webkit-backdrop-filter: blur(2px);\n}")).toEqual([2]);
    expect(collapsedPairs("a{backdrop-filter:none;/* x */-webkit-backdrop-filter:none}")).toEqual([1]);
    expect(collapsedPairs("a { backdrop-filter: blur(2px); }")).toEqual([]);
    expect(collapsedPairs("a { -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); }")).toEqual([]);
    expect(collapsedPairs("a { backdrop-filter: none; } b { -webkit-backdrop-filter: none; }")).toEqual([]);
  });

  it("never follows the standard property with a hand-written -webkit- copy", () => {
    const files = cssFiles(join(ROOT, "app"));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((path) => {
      const file = relative(ROOT, path).split(sep).join("/");
      if (FIXED_ELSEWHERE.has(file)) return [];
      return collapsedPairs(readFileSync(path, "utf8")).map((line) => `${file}:${line}`);
    });
    expect(offenders, "Write only `backdrop-filter`; the build adds the -webkit- copy").toEqual([]);
  });
});

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");

/** Every innermost rule of a stylesheet as [selector, declarations]; @media and other blocks contribute their inner rules. */
function rules(css: string): Array<[string, string]> {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => [match[1].trim(), match[2]]);
}

const hides = (declarations: string) => /display\s*:\s*none/.test(declarations);

describe("Notes keeps the shell's Spaces navigation", () => {
  // Regression: a rule hid every child of the shell but <main> whenever Notes was unlocked. In a document the Notes header and its
  // "Back to Sylf" link are hidden too, which left no way out of Notes.
  it("no global rule hides the shell's rail, spacer or mobile top bar", () => {
    const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
    const offending = rules(css).filter(([selector, declarations]) => selector.includes("[data-sylf-shell]") && hides(declarations));
    expect(offending).toEqual([]);
  });

  it("no Notes stylesheet reaches outside the Notes screen to hide the shell", () => {
    const dir = join(ROOT, "app/notes");
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".css"))) {
      const css = readFileSync(join(dir, file), "utf8");
      expect(css, file).not.toMatch(/data-sylf-shell|:global\([^)]*(aside|nav|header)/);
    }
  });

  it("documents still drop only the immersive-mode button from the top bar", () => {
    const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
    const notesRules = rules(css).filter(([selector]) => /data-notes-(workspace|document)/.test(selector));
    expect(notesRules.map(([selector]) => selector)).toEqual([
      'body:has([data-notes-document="true"]) [data-testid="immersive-mode-btn-top-bar"]',
    ]);
  });
});

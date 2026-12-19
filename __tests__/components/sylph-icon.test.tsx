import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { SylphIcon } from "@/app/components/icons";

describe("SylphIcon", () => {
  it("renders a currentColor geometric SVG emblem with accessible defaults", () => {
    const { container } = render(<SylphIcon />);
    const svg = container.querySelector('svg[data-sylph-icon="true"]');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute("width", "16");
    expect(svg).toHaveAttribute("height", "16");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(svg?.innerHTML).not.toMatch(/#[0-9a-f]{3,8}/i);
    expect(svg?.innerHTML).toContain("currentColor");
  });

  it("forwards custom size, className, and SVG props", () => {
    const { container } = render(
      <SylphIcon
        size={24}
        className="text-accent-text-light shrink-0"
        aria-hidden={false}
        aria-label="Sylph balance"
        role="img"
      />
    );
    const svg = container.querySelector('svg[data-sylph-icon="true"]');
    expect(svg).toHaveAttribute("width", "24");
    expect(svg).toHaveAttribute("height", "24");
    expect(svg).toHaveAttribute("aria-label", "Sylph balance");
    expect(svg).toHaveAttribute("aria-hidden", "false");
    expect(svg).toHaveAttribute("role", "img");
    expect(svg?.getAttribute("class")).toContain("text-accent-text-light");
  });
});

describe("Overlay & Focus Party safe centering CSS contracts", () => {
  const root = process.cwd();

  it("centers System Hub safely with flex column backdrop and margin: auto dialog shell", () => {
    const css = fs.readFileSync(
      path.join(root, "app/components/SettingsPanel.module.css"),
      "utf8"
    );
    expect(css).toMatch(/\.hubBackdrop\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;[\s\S]*overflow-y:\s*auto;/);
    expect(css).toMatch(/\.dialogShell\s*\{[\s\S]*max-width:\s*880px;[\s\S]*margin:\s*auto;/);
    // A hand-written -webkit- prefix makes the build drop the standard property, and Chrome then shows no blur.
    expect(css).toMatch(/\n\s*backdrop-filter:\s*blur\(/);
    expect(css).not.toMatch(/-webkit-backdrop-filter:/);
  });

  it("centers Focus Party timer across the viewport with desktop grid tracks", () => {
    const css = fs.readFileSync(
      path.join(root, "app/social/components/focus-party/FocusParty.module.css"),
      "utf8"
    );
    expect(css).toMatch(/\.roomBody\s*\{[\s\S]*grid-template-columns:\s*300px minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.roomStage\s*\{[\s\S]*grid-column:\s*1 \/ -1;[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;/);
    expect(css).toMatch(/\.roomStage\[data-timer-align="left"\]\s*\{[\s\S]*grid-column:\s*2;/);
  });
});

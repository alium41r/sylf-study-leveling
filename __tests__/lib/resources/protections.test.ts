// Resources' standing protections, checked so a later change cannot quietly undo them.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hrefForSpace, destinationsFor } from "@/lib/spaces-navigation";
import { resourcesEnabled } from "@/lib/resources/server/access";

const tracked = (pattern: string) => execFileSync("git", ["ls-files", "--", pattern], { encoding: "utf8" }).split("\n").filter(Boolean);

describe("Resources protections", () => {
  it("never ships a PDF from public/ or keeps one in a resources folder", () => {
    expect(tracked("public/**/*.pdf")).toEqual([]);
    expect(tracked("public/**/*.PDF")).toEqual([]);
    expect([...tracked("app/resources/**"), ...tracked("lib/resources/**"), ...tracked("resource-bank/**")].filter((f) => /\.pdf$/i.test(f))).toEqual([]);
  });

  it("is off in production unless switched on, and the switch wins everywhere", () => {
    expect(resourcesEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(resourcesEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(resourcesEnabled({ NODE_ENV: "production", ENABLE_RESOURCES: "true" })).toBe(true);
    expect(resourcesEnabled({ NODE_ENV: "development", ENABLE_RESOURCES: "false" })).toBe(false);
    expect(resourcesEnabled({ NODE_ENV: "production", ENABLE_RESOURCES: "yes" })).toBe(false);
  });

  it("shows the rail entry, or a remembered visit, only to approved accounts", () => {
    expect(destinationsFor("workspace").some((d) => d.id === "resources")).toBe(false);
    expect(destinationsFor("workspace", { isAdmin: true }).some((d) => d.id === "resources")).toBe(false);
    expect(hrefForSpace("workspace", { workspace: "resources" })).not.toBe("/resources");
    expect(hrefForSpace("workspace", { workspace: "resources" }, { resources: true })).toBe("/resources");
  });

  it("marks Resources and sign-in as never indexed", () => {
    const config = readFileSync("next.config.ts", "utf8");
    for (const route of ["/resources", "/api/resources/:path*", "/login"]) expect(config).toContain(`"${route}"`);
    expect(config).toContain("noindex, nofollow, noarchive");
    expect(readFileSync("app/resources/layout.tsx", "utf8")).toContain("pageHasResourcesAccess");
  });

  it("is not listed in a sitemap or robots file", () => {
    const listed = [...tracked("app/sitemap.*"), ...tracked("app/robots.*"), ...tracked("public/sitemap*.xml"), ...tracked("public/robots.txt")];
    for (const file of listed) expect(readFileSync(file, "utf8")).not.toMatch(/resources|past-papers/i);
  });
});

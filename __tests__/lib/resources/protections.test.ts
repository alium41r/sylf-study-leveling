// Resources' standing protections, checked so a later change cannot quietly undo them.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hrefForSpace, destinationsFor } from "@/lib/spaces-navigation";
import { resourcesEnabled } from "@/lib/resources/server/access";

const tracked = (pattern: string) => execFileSync("git", ["ls-files", "--", pattern], { encoding: "utf8" }).split("\n").filter(Boolean);

describe("Resources protections", () => {
  it("never ships a PDF from public/ or keeps one in a resources folder", () => {
    expect(tracked("public/**/*.pdf")).toEqual([]);
    expect(tracked("public/**/*.PDF")).toEqual([]);
    expect([...tracked("app/resources/**"), ...tracked("lib/resources/**"), ...tracked("resource-bank/**"), ...tracked("resources-staging/**")].filter((f) => /\.pdf$/i.test(f))).toEqual([]);
    // The local library keeps only its README in git.
    expect(tracked("a-level-resources/**").filter((f) => f !== "a-level-resources/README.md")).toEqual([]);
  });

  it("is off in production unless switched on, and the switch wins everywhere", () => {
    expect(resourcesEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(resourcesEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(resourcesEnabled({ NODE_ENV: "production", ENABLE_RESOURCES: "true" })).toBe(true);
    expect(resourcesEnabled({ NODE_ENV: "development", ENABLE_RESOURCES: "false" })).toBe(false);
    expect(resourcesEnabled({ NODE_ENV: "production", ENABLE_RESOURCES: "yes" })).toBe(false);
  });

  it("shows the rail entry, or a remembered visit, only to accounts that may use or ask for Resources", () => {
    expect(destinationsFor("workspace").some((d) => d.id === "resources")).toBe(false);
    expect(destinationsFor("workspace", { isAdmin: true }).some((d) => d.id === "resources")).toBe(false);
    expect(hrefForSpace("workspace", { workspace: "resources" })).not.toBe("/resources");
    expect(hrefForSpace("workspace", { workspace: "resources" }, { resources: true })).toBe("/resources");
  });

  it("marks Resources and sign-in as never indexed", () => {
    const config = readFileSync("next.config.ts", "utf8");
    for (const route of ["/resources", "/api/resources/:path*", "/login"]) expect(config).toContain(`"${route}"`);
    expect(config).toContain("noindex, nofollow, noarchive");
    // The layout reads the account's status on the server: off or signed out is a 404, and only approved accounts get the pages.
    const layout = readFileSync("app/resources/layout.tsx", "utf8");
    expect(layout).toContain("pageResourcesStatus");
    expect(layout).toMatch(/status === "off"\) notFound\(\)/);
    expect(layout).toMatch(/status !== "approved"\) return <ResourcesRequestScreen/);
  });

  it("is not listed in a sitemap or robots file", () => {
    const listed = [...tracked("app/sitemap.*"), ...tracked("app/robots.*"), ...tracked("public/sitemap*.xml"), ...tracked("public/robots.txt")];
    for (const file of listed) expect(readFileSync(file, "utf8")).not.toMatch(/resources|past-papers/i);
  });

  it("keeps server-only Resources code out of client files", () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const files = [...walk("app/components/pdf-reader"), ...walk("app/resources"), ...walk("lib/resources").filter((f) => !f.includes("/server/"))].filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      // The layout is a server component and may check access; nothing a browser bundle loads may.
      if (file === "app/resources/layout.tsx") continue;
      expect(source, file).not.toMatch(/lib\/resources\/server|@\/lib\/prisma|server-only/);
    }
  });
});

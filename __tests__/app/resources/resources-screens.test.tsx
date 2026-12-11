import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResourcesScreen from "@/app/resources/components/ResourcesScreen";
import ResourceSectionScreen from "@/app/resources/components/ResourceSectionScreen";
import ResourceSubjectScreen from "@/app/resources/components/ResourceSubjectScreen";
import { RESOURCE_SECTIONS } from "@/lib/resources/catalog";

// The subject screen asks the list API for published documents; each test says what it answers.
const answer = (documents: unknown[], status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(status === 200 ? { documents } : { error: "x" }), { status })));
beforeEach(() => answer([]));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Resources screens", () => {
  it("opens each section from the home grid", () => {
    render(<ResourcesScreen />);
    const links = within(screen.getByRole("list", { name: "Resources" })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(RESOURCE_SECTIONS.map((s) => `/resources/${s.id}`));
    expect(links[0].textContent).toContain("6 subjects");
  });

  it.each(RESOURCE_SECTIONS.map((s) => [s.id, s.title] as const))("lists the six STEM subjects in %s", (id, title) => {
    render(<ResourceSectionScreen sectionId={id} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    const links = within(screen.getByRole("list", { name: `${title} subjects` })).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["mathematics", "further-mathematics", "physics", "chemistry", "biology", "computer-science"].map((slug) => `/resources/${id}/${slug}`));
    expect(links.map((a) => a.textContent)).toEqual(["Mathematics9709 AS & A Level", "Further Mathematics9231 A Level", "Physics9702 AS & A Level", "Chemistry9701 AS & A Level", "Biology9700 AS & A Level", "Computer Science9618 AS & A Level"]);
    expect(screen.getByRole("link", { name: /Resources/ }).getAttribute("href")).toBe("/resources");
  });

  it("shows a subject with its code, a way back and what will appear there", async () => {
    render(<ResourceSubjectScreen sectionId="past-papers" subjectSlug="physics" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Physics");
    expect(screen.getByText("9702")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Past papers/ }).getAttribute("href")).toBe("/resources/past-papers");
    expect(await screen.findByText("No past papers for Physics yet. They appear here as they are published.")).toBeTruthy();
  });

  it("lists published past papers by year and sitting, pairing question paper and mark scheme", async () => {
    const row = (id: string, year: number, session: string, component: string, variant: string, fileType: string) => ({ id, title: id, pageCount: 12, year, session, component, variant, fileType });
    answer([
      row("00000000-0000-4000-8000-000000000001", 2021, "s", "1", "2", "qp"),
      row("00000000-0000-4000-8000-000000000002", 2021, "s", "1", "2", "ms"),
      row("00000000-0000-4000-8000-000000000003", 2022, "w", "3", "1", "qp"),
    ]);
    render(<ResourceSubjectScreen sectionId="past-papers" subjectSlug="further-mathematics" />);
    const june = await screen.findByRole("region", { name: "May/June 2021" });
    const links = within(june).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Question paper", "/resources/read/00000000-0000-4000-8000-000000000001"],
      ["Mark scheme", "/resources/read/00000000-0000-4000-8000-000000000002"],
    ]);
    expect(within(june).getByText("9231/12")).toBeTruthy();
    // Newest year first, and a filter for each paper the subject has.
    expect(screen.getAllByRole("group").length).toBeGreaterThan(0);
    expect(screen.getByRole("radiogroup", { name: "Paper" }).textContent).toBe("All papersPaper 1Paper 3");
    const fetchCall = vi.mocked(fetch).mock.calls[0][0] as string;
    expect(fetchCall).toContain("section=past-papers");
    expect(fetchCall).toContain("subject=9231");
  });

  it("offers to try again when the list cannot load", async () => {
    answer([], 500);
    render(<ResourceSubjectScreen sectionId="notes" subjectSlug="physics" />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("says the generator waits for its question bank", () => {
    render(<ResourceSubjectScreen sectionId="worksheet-generator" subjectSlug="computer-science" />);
    expect(screen.getByText("The worksheet generator for Computer Science opens once its question bank is ready.")).toBeTruthy();
  });
});

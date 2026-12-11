import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResourcesScreen from "@/app/resources/components/ResourcesScreen";
import ResourceSectionScreen from "@/app/resources/components/ResourceSectionScreen";
import ResourceSubjectScreen from "@/app/resources/components/ResourceSubjectScreen";
import ResourcePaperScreen from "@/app/resources/components/ResourcePaperScreen";
import { RESOURCE_SECTIONS } from "@/lib/resources/catalog";
import { clearClientCache, readCachedJSON } from "@/lib/client-data-cache";

// The subject screen asks the list API for published documents; each test says what it answers.
const answer = (documents: unknown[], status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(status === 200 ? { documents } : { error: "x" }), { status })));
beforeEach(() => answer([]));
afterEach(() => {
  cleanup();
  clearClientCache();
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
    render(<ResourceSubjectScreen sectionId="notes" subjectSlug="physics" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Physics");
    expect(screen.getByText("9702")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Notes/ }).getAttribute("href")).toBe("/resources/notes");
    expect(await screen.findByText("No notes for Physics yet. They appear here as they are published.")).toBeTruthy();
  });

  it("shows a subject's papers as cards, opening only those with published papers", async () => {
    const row = (id: string, year: number, session: string, component: string, variant: string, fileType: string) => ({ id, title: id, pageCount: 12, year, session, component, variant, fileType });
    answer([
      row("00000000-0000-4000-8000-000000000001", 2021, "s", "1", "2", "qp"),
      row("00000000-0000-4000-8000-000000000002", 2021, "s", "1", "2", "ms"),
      row("00000000-0000-4000-8000-000000000003", 2024, "w", "1", "1", "qp"),
    ]);
    render(<ResourceSubjectScreen sectionId="past-papers" subjectSlug="further-mathematics" />);
    const grid = screen.getByRole("list", { name: "Further Mathematics papers" });
    const paper1 = await within(grid).findByRole("link", { name: /Paper 1/ });
    expect(paper1.getAttribute("href")).toBe("/resources/past-papers/further-mathematics/paper-1");
    expect(paper1.textContent).toContain("Further Pure Mathematics 1");
    expect(paper1.textContent).toContain("2021–2024 · 2 papers");
    // Papers 2 to 4 have nothing yet: they show, but do not open.
    expect(within(grid).getAllByRole("link")).toHaveLength(1);
    expect(within(grid).getAllByText("Coming soon")).toHaveLength(3);
    expect(within(grid).getByText("Further Mechanics")).toBeTruthy();
    const fetchCall = vi.mocked(fetch).mock.calls[0][0] as string;
    expect(fetchCall).toContain("section=past-papers");
    expect(fetchCall).toContain("subject=9231");
  });

  it("filters one paper's sittings by type, sitting, variant and year, and keeps the choice", async () => {
    const row = (n: number, year: number, session: string, variant: string, fileType: string) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, title: "t", pageCount: 12, year, session, component: "3", variant, fileType });
    answer([row(1, 2021, "s", "1", "qp"), row(2, 2021, "s", "1", "ms"), row(3, 2021, "w", "2", "qp"), row(4, 2022, "s", "1", "qp"), row(5, 2022, "s", "1", "ms")]);
    sessionStorage.clear();
    const view = render(<ResourcePaperScreen subjectSlug="further-mathematics" paper="paper-3" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Paper 3: Further Mechanics" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Further Mathematics/ }).getAttribute("href")).toBe("/resources/past-papers/further-mathematics");
    await screen.findByRole("heading", { level: 2, name: "2022" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["2022", "2021"]);
    const june21 = screen.getByRole("listitem", { name: "May/June 2021, variant 1" });
    expect(within(june21).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Question paper", "/resources/read/00000000-0000-4000-8000-000000000001"],
      ["Mark scheme", "/resources/read/00000000-0000-4000-8000-000000000002"],
    ]);
    expect(within(june21).getByText("9231/31")).toBeTruthy();
    expect(screen.getByText("3 results")).toBeTruthy();

    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Type" })).getByRole("radio", { name: "Mark schemes" }));
    expect(screen.getByText("2 results")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Question paper" })).toBeNull();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Year" })).getByRole("radio", { name: "2021" }));
    expect(screen.getByText("1 result")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Sitting" }).textContent).toBe("AllMay/JuneOct/Nov");

    // Coming back (from the reader) finds the same filters.
    view.unmount();
    render(<ResourcePaperScreen subjectSlug="further-mathematics" paper="paper-3" />);
    expect(await screen.findByText("1 result")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("3 results")).toBeTruthy();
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

  it("keeps a loaded list in the client cache, so going back paints without waiting", async () => {
    answer([]);
    const { unmount } = render(<ResourceSubjectScreen sectionId="topicals" subjectSlug="further-mathematics" />);
    await screen.findByText(/No topicals|nothing|yet/i).catch(() => null);
    await vi.waitFor(() => expect(readCachedJSON("/api/resources/documents?section=topicals&subject=9231")).not.toBeNull());
    unmount();
    vi.mocked(fetch).mockClear();
    render(<ResourceSubjectScreen sectionId="topicals" subjectSlug="further-mathematics" />);
    expect(screen.queryByRole("status", { name: /Loading/ })).toBeNull();
  });
});

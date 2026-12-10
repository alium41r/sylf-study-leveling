import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ResourcesScreen from "@/app/resources/components/ResourcesScreen";
import ResourceSectionScreen from "@/app/resources/components/ResourceSectionScreen";
import ResourceSubjectScreen from "@/app/resources/components/ResourceSubjectScreen";
import { RESOURCE_SECTIONS } from "@/lib/resources/catalog";

afterEach(cleanup);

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

  it("shows a subject with its code, a way back and what will appear there", () => {
    render(<ResourceSubjectScreen sectionId="past-papers" subjectSlug="physics" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Physics");
    expect(screen.getByText("9702")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Past papers/ }).getAttribute("href")).toBe("/resources/past-papers");
    expect(screen.getByText("No past papers for Physics yet. They appear here as they are published.")).toBeTruthy();
  });

  it("says the generator waits for its question bank", () => {
    render(<ResourceSubjectScreen sectionId="worksheet-generator" subjectSlug="computer-science" />);
    expect(screen.getByText("The worksheet generator for Computer Science opens once its question bank is ready.")).toBeTruthy();
  });
});

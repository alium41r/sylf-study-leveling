import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MyLibraryScreen from "@/app/resources/components/MyLibraryScreen";
import ResourcesScreen from "@/app/resources/components/ResourcesScreen";
import { clearClientCache } from "@/lib/client-data-cache";
import type { MyLibraryEntry, MyLibrarySnapshot } from "@/lib/resources/library";

const HASH = (n: number) => String(n).repeat(64).slice(0, 64);
const entry = (n: number, over: Partial<MyLibraryEntry> = {}): MyLibraryEntry => ({
  key: `pdf:${HASH(n)}`, kind: "past-paper", title: `Paper ${n}`, originalTitle: `Paper ${n}`, renamed: false, subjectCode: "9231", detail: "May/Jun 2021 · Paper 11 · Question paper",
  href: `/resources/read/${n}`, pageCount: 20, inkedPages: 3, pinned: false, folderId: null, updatedAt: new Date().toISOString(), ...over,
});
const FOLDER = { id: "11111111-1111-4111-8111-111111111111", name: "Mock exams", position: 0 };

let snapshot: MyLibrarySnapshot;
let calls: { url: string; method: string; body: unknown }[];
let reply: (url: string, method: string) => Response | null;

beforeEach(() => {
  calls = [];
  reply = () => null;
  snapshot = { entries: [entry(1, { updatedAt: "2026-12-01T00:00:00.000Z" }), entry(2, { kind: "worksheet", title: "Mechanics sheet", originalTitle: "Mechanics sheet", href: "/resources/worksheets/x", key: "worksheet:22222222-2222-4222-8222-222222222222", subjectCode: "9709" })], folders: [FOLDER] };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    return reply(url, method) ?? (method === "GET" ? new Response(JSON.stringify(snapshot)) : new Response(JSON.stringify({ ok: true })));
  }));
});
afterEach(() => {
  cleanup();
  clearClientCache();
  vi.unstubAllGlobals();
});

const cards = () => within(screen.getByRole("list", { name: "Your work" })).getAllByRole("listitem");

describe("My library", () => {
  it("is reached from the Resources home", () => {
    render(<ResourcesScreen />);
    expect(screen.getByRole("link", { name: /My library/ }).getAttribute("href")).toBe("/resources/library");
  });

  it("shows the student's work, each opening where they left off", async () => {
    render(<MyLibraryScreen />);
    expect(await screen.findByRole("list", { name: "Your work" })).toBeTruthy();
    expect(cards()).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Open Mechanics sheet" }).getAttribute("href")).toBe("/resources/worksheets/x");
    expect(screen.getByRole("link", { name: "Open Paper 1" }).getAttribute("href")).toBe("/resources/read/1");
  });

  it("says so when there is nothing yet", async () => {
    snapshot = { entries: [], folders: [] };
    render(<MyLibraryScreen />);
    expect(await screen.findByText(/Nothing here yet/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse Resources" }).getAttribute("href")).toBe("/resources");
  });

  it("filters by search and by type", async () => {
    render(<MyLibraryScreen />);
    await screen.findByRole("list", { name: "Your work" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search your library" }), { target: { value: "mechanics" } });
    expect(cards()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    fireEvent.click(screen.getByRole("radio", { name: "Worksheets" }));
    expect(cards()).toHaveLength(1);
    expect(screen.getByText("Mechanics sheet")).toBeTruthy();
  });

  it("renames, files and pins from the edit dialog, sending only what changed", async () => {
    render(<MyLibraryScreen />);
    await screen.findByRole("list", { name: "Your work" });
    fireEvent.click(screen.getByRole("button", { name: "Edit Paper 1" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "  Weak   spots " } });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Mock exams" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Weak spots")).toBeTruthy());
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ key: `pdf:${HASH(1)}`, title: "Weak spots", folderId: FOLDER.id });
    expect(screen.queryByText("Paper 1")).toBeNull();
  });

  it("pins in one tap and puts the pin back when the server refuses", async () => {
    reply = (_url, method) => (method === "PATCH" ? new Response(JSON.stringify({ error: "No." }), { status: 500 }) : null);
    render(<MyLibraryScreen />);
    await screen.findByRole("list", { name: "Your work" });
    fireEvent.click(screen.getByRole("button", { name: "Pin Paper 1" }));
    expect(await screen.findByText("No.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pin Paper 1" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("deletes only after it has said what will go", async () => {
    render(<MyLibraryScreen />);
    await screen.findByRole("list", { name: "Your work" });
    fireEvent.click(screen.getByRole("button", { name: "Delete Paper 1" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    expect(dialog.textContent).toContain("The past paper itself stays in Resources");
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(calls.find((c) => c.method === "DELETE")?.url).toBe(`/api/resources/library/items?key=${encodeURIComponent(`pdf:${HASH(1)}`)}`);
  });

  it("makes a folder and files nothing until asked", async () => {
    reply = (url, method) => (method === "POST" && url.endsWith("/folders") ? new Response(JSON.stringify({ folder: { id: "33333333-3333-4333-8333-333333333333", name: "Weak topics", position: 1 } }), { status: 201 }) : null);
    render(<MyLibraryScreen />);
    await screen.findByRole("list", { name: "Your work" });
    fireEvent.click(screen.getByRole("button", { name: "New folder" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    fireEvent.change(within(dialog).getByLabelText("Folder name"), { target: { value: "Weak topics" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Make folder" }));
    expect(await screen.findByRole("radio", { name: /Weak topics/ })).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Weak topics" });
  });

  it("shows the server's reason when a folder name is taken", async () => {
    reply = (_url, method) => (method === "POST" ? new Response(JSON.stringify({ error: "You already have a folder with that name." }), { status: 409 }) : null);
    render(<MyLibraryScreen />);
    await screen.findByRole("list", { name: "Your work" });
    fireEvent.click(screen.getByRole("button", { name: "New folder" }));
    const dialog = await screen.findByRole("dialog", { hidden: true });
    fireEvent.change(within(dialog).getByLabelText("Folder name"), { target: { value: "Mock exams" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Make folder" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("already have a folder");
  });

  it("offers a way to retry when the library cannot be loaded", async () => {
    reply = () => new Response("{}", { status: 500 });
    render(<MyLibraryScreen />);
    expect(await screen.findByText(/could not be loaded/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

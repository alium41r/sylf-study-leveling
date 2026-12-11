import { beforeEach, describe, expect, it, vi } from "vitest";

const destroy = vi.fn(async () => undefined);
const getDocument = vi.fn(() => ({
  promise: Promise.resolve({
    numPages: 1,
    getPage: async () => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
      render: () => ({ promise: Promise.resolve() }),
      cleanup: () => undefined,
    }),
  }),
  destroy,
}));
vi.mock("pdfjs-dist", () => ({ GlobalWorkerOptions: {}, getDocument }));

import { openPdfSource } from "@/app/components/pdf-reader/pdf-engine";

const input = (key: string) => ({ key, url: `/${key}.pdf` });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => { destroy.mockClear(); getDocument.mockClear(); });

describe("pdf engine pool", () => {
  it("shares one document by key and closes it when the last holder lets go", async () => {
    const a = openPdfSource(input("shared")), b = openPdfSource(input("shared"));
    await a.pages();
    expect(getDocument).toHaveBeenCalledTimes(1);
    a.release();
    a.release(); // letting go twice must not count twice
    await flush();
    expect(destroy).not.toHaveBeenCalled();
    b.release();
    await flush();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("opens a fresh document for a key reopened after it was closed", async () => {
    const a = openPdfSource(input("again"));
    await a.pages();
    a.release();
    const b = openPdfSource(input("again"));
    await b.pages();
    expect(getDocument).toHaveBeenCalledTimes(2);
    a.release();
    await flush();
    expect(destroy).toHaveBeenCalledTimes(1); // only the first
    const c = openPdfSource(input("again"));
    expect(getDocument).toHaveBeenCalledTimes(2); // b is still pooled, so c shares it
    b.release(); c.release();
  });

  it("drops pixels from a render that is no longer current, so it cannot cover a newer one", async () => {
    const source = openPdfSource(input("render"));
    await source.pages();
    const canvas = document.createElement("canvas");
    canvas.width = 5;
    await source.render(0, canvas, 300, () => false);
    expect(canvas.width).toBe(5);
    await source.render(0, canvas, 300, () => true);
    expect(canvas.width).toBe(300);
    source.release();
  });
});

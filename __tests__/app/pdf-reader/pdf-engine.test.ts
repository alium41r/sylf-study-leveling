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

  it("evicts a failed open from the pool so subsequent retries can succeed", async () => {
    getDocument.mockImplementationOnce(() => ({
      promise: Promise.reject(new Error("transient read failure")) as never,
      destroy,
    }));
    const first = openPdfSource(input("retry-me"));
    await expect(first.pages()).rejects.toThrow("This file could not be read as a PDF.");
    first.release();
    const second = openPdfSource(input("retry-me"));
    const pages = await second.pages();
    expect(pages).toEqual([{ width: 600, height: 800 }]);
    expect(getDocument).toHaveBeenCalledTimes(2);
    second.release();
  });

  it("reads a single page size in O(1) and cancels superseded renders on the same canvas", async () => {
    const cancelFirst = vi.fn();
    let rejectFirst!: (reason?: unknown) => void;
    const cleanup = vi.fn();
    let renderCalls = 0;
    getDocument.mockImplementationOnce(() => ({
      promise: Promise.resolve({
        numPages: 50,
        getPage: async () => ({
          getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
          render: () => {
            renderCalls++;
            if (renderCalls === 1) {
              return {
                cancel: () => {
                  cancelFirst();
                  const err = new Error("cancelled");
                  err.name = "RenderingCancelledException";
                  rejectFirst(err);
                },
                promise: new Promise<void>((_, reject) => { rejectFirst = reject; }),
              };
            }
            return { cancel: vi.fn(), promise: Promise.resolve() };
          },
          cleanup,
        }),
      }),
      destroy,
    }));
    const source = openPdfSource(input("cancel-race"));
    // O(1) pageSize does not scan all 50 pages.
    expect(await source.pageSize(0)).toEqual({ width: 600, height: 800 });
    const canvas = document.createElement("canvas");
    const first = source.render(0, canvas, 400, () => true);
    await flush();
    const second = source.render(0, canvas, 600, () => true);
    await Promise.all([first, second]);
    expect(cancelFirst).toHaveBeenCalledTimes(1);
    expect(canvas.width).toBe(600);
    source.release();
  });
});

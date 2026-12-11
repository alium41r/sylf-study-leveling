// In the browser: fetches the papers a worksheet crops from (short-lived URLs from the worksheet API, straight from the private
// bucket) and composes the PDF in a worker. Nothing is stored; the same worksheet always composes to the same pages.
import type { LayoutPage } from "./layout";

export interface WorksheetFiles {
  title: string;
  pages: LayoutPage[];
  /** Document id → presigned URL. */
  sources: Record<string, string>;
}

export async function buildWorksheetPdf(files: WorksheetFiles, signal?: AbortSignal, onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const entries = Object.entries(files.sources);
  let fetched = 0;
  const sources: Record<string, Uint8Array> = {};
  await Promise.all(
    entries.map(async ([id, url]) => {
      const response = await fetch(url, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("A source paper could not be fetched.");
      sources[id] = new Uint8Array(await response.arrayBuffer());
      onProgress?.(++fetched, entries.length + files.pages.length);
    }),
  );
  signal?.throwIfAborted();
  return new Promise<Uint8Array>((resolve, reject) => {
    const worker = new Worker(new URL("./compose.worker.ts", import.meta.url), { type: "module" });
    const stop = () => {
      worker.terminate();
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      stop();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<{ progress?: { page: number; total: number }; bytes?: Uint8Array; error?: string }>) => {
      const data = event.data;
      if (data.progress) onProgress?.(entries.length + data.progress.page, entries.length + data.progress.total);
      else if (data.error) {
        stop();
        reject(new Error(data.error));
      } else if (data.bytes) {
        stop();
        resolve(data.bytes);
      }
    };
    worker.onerror = () => {
      stop();
      reject(new Error("The worksheet could not be built."));
    };
    worker.postMessage({ title: files.title, pages: files.pages, sources }, Object.values(sources).map((b) => b.buffer as ArrayBuffer));
  });
}

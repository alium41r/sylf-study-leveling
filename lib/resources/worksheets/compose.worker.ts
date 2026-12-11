// Composes a worksheet PDF off the main thread, so the page stays responsive while the source papers are embedded.
import { composeWorksheet, type ComposeJob } from "./compose";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ComposeJob>) => void) | null;
  postMessage: (value: unknown, transfer?: Transferable[]) => void;
};
scope.onmessage = (event) => {
  void composeWorksheet(event.data, (page, total) => scope.postMessage({ progress: { page, total } }))
    .then((bytes) => scope.postMessage({ bytes }, [bytes.buffer as ArrayBuffer]))
    .catch((error) => scope.postMessage({ error: error instanceof Error ? error.message : "The worksheet could not be built." }));
};

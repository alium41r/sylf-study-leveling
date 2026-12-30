/**
 * Purchases, the story and jobs: one request at a time. Only finishing something needs the saved island, because the server
 * judges what is on it. The rest goes ahead even when the island will not save, since buying may be what fixes that.
 */
import type { ActionOutcome } from "../client";
import type { ActionResult } from "../contracts";
import type { Saver } from "./saver";

export interface ActionHost {
  saver: Pick<Saver, "flush" | "pending">;
  isBusy(): boolean;
  setBusy(busy: boolean): void;
  closed(): boolean;
  /** Takes the server's answer everywhere it is used. */
  apply(answer: Extract<ActionOutcome, { status: "ok" }>): void;
}

export const failed = (code: string, message: string): ActionResult => ({ ok: false, code, message });

export function createActions(host: ActionHost) {
  return async (run: () => Promise<ActionOutcome>, needs?: "saved"): Promise<ActionResult> => {
    if (host.isBusy()) return failed("busy", "One moment, the last one is still being answered.");
    host.setBusy(true);
    try {
      await host.saver.flush();
      if (needs && host.saver.pending) return failed("unsaved", "Your island could not be saved first. Try again in a moment.");
      const outcome = await run();
      if (host.closed()) return failed("closed", "The world was closed.");
      if (outcome.status === "refused") return failed(outcome.code, outcome.message);
      if (outcome.status !== "ok") return failed(outcome.status, "Sylf could not be reached. Try again.");
      host.apply(outcome);
      // What was just bought may be what the island was waiting for.
      if (host.saver.pending) void host.saver.flush();
      return { ok: true, ...(outcome.paid ? { paid: outcome.paid } : {}) };
    } catch (error) {
      console.error(error);
      return failed("error", "Something went wrong. Try again.");
    } finally {
      if (!host.closed()) host.setBusy(false);
    }
  };
}

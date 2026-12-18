// The contract between the canvas's tool host and every tool that runs inside a window. Mirrors native's ToolProps
// (native/apps/sylf/src/spaces/workspace/tools/shared.tsx): a tool gets its window, how alive it may be, and a way to
// patch the small state that is kept in the Workspace snapshot. Everything bigger lives with the tool's own owner.
import type { ToolLifecycle } from "@/lib/workspace/lifecycle";
import type { ToolState, WorkspaceWindow } from "@/lib/workspace/windows";

export interface ToolProps {
  /** The window this tool runs in. `window.state` holds what the tool patched before (e.g. a note id, a session id). */
  window: WorkspaceWindow;
  /** "active": focused and in view. "visible": in view. "background": kept warm, hidden. "suspended" tools are never mounted. */
  lifecycle: ToolLifecycle;
  /** Merge a patch into this window's persisted state. Keep it small: ids, scroll positions, a title. Set `title` to rename the window. */
  patch: (state: ToolState) => void;
}

/** A tool is seen (takes input, is announced) only while active or visible. Background tools must stop timers/animations. */
export const isSeen = (lifecycle: ToolLifecycle) => lifecycle === "active" || lifecycle === "visible";

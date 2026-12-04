// The Focus Space's tools: one list the dock, the More panel, the windows and the keyboard all read.
import { useMemo } from "react";
import type { IconName } from "@sylf/design-system";
import { useAudio } from "../../audio/engine";
import { useSessionState } from "../../context";
import type { FocusToolId } from "../preferences";
import { FocusAudioMixerTool } from "./FocusAudioMixerTool";
import { FocusCalculatorTool } from "./FocusCalculatorTool";
import { FocusChecklistTool } from "./FocusChecklistTool";
import { FocusQuestInfoTool } from "./FocusQuestInfoTool";
import { FocusScratchpadTool } from "./FocusScratchpadTool";
import { FocusSylvieTool } from "./FocusSylvieTool";
import { focusToolWindows, type ToolBounds } from "./windows";

export interface FocusToolSpec {
  id: FocusToolId;
  title: string;
  /** What the tool is for, in the More panel. */
  detail: string;
  icon: IconName;
  testID: string;
  /** Alt and this digit opens or closes it, on a keyboard. */
  key: string;
}

export const FOCUS_TOOLS: readonly FocusToolSpec[] = [
  { id: "audio", title: "Sound", detail: "Ambience, music and your own files", icon: "audio", testID: "environment-sound", key: "1" },
  { id: "checklist", title: "Objectives", detail: "What this session is for", icon: "checkList", testID: "environment-checklist", key: "2" },
  { id: "scratchpad", title: "Scratchpad", detail: "Quick notes that stay with the session", icon: "notes", testID: "environment-scratchpad", key: "3" },
  { id: "calculator", title: "Calculator", detail: "Scientific keypad", icon: "calculator", testID: "environment-calculator", key: "4" },
  { id: "sylvie", title: "Sylvie", detail: "Ask about what you are studying", icon: "sylvie", testID: "environment-sylvie", key: "5" },
  { id: "quest", title: "Quest", detail: "The quest and goal behind this session", icon: "info", testID: "environment-quest", key: "6" },
];

export const FOCUS_TOOL_MAP = new Map(FOCUS_TOOLS.map((tool) => [tool.id, tool]));

export function FocusToolBody({ id }: { id: FocusToolId }) {
  switch (id) {
    case "audio":
      return <FocusAudioMixerTool />;
    case "checklist":
      return <FocusChecklistTool />;
    case "scratchpad":
      return <FocusScratchpadTool />;
    case "calculator":
      return <FocusCalculatorTool />;
    case "sylvie":
      return <FocusSylvieTool />;
    case "quest":
      return <FocusQuestInfoTool />;
  }
}

/** Whether something is going on in a tool while its window is shut: sound playing, objectives left to do. */
export function useToolActivity() {
  const audio = useAudio();
  const sessionState = useSessionState();
  const soundPlaying = !audio.muted && (audio.status === "playing" || audio.layers.some((layer) => layer.status === "playing"));
  const objectives = sessionState.active ? sessionState.active.objectives ?? [] : sessionState.pendingObjectives ?? [];
  const objectivesOpen = objectives.some((objective) => !objective.done);
  return useMemo(() => ({ soundPlaying, objectivesOpen }), [soundPlaying, objectivesOpen]);
}

/** The window store's actions, bound to the room windows may use and to how many may be open at once. */
export function useToolActions(bounds: ToolBounds, limit: number) {
  return useMemo(
    () => ({
      toggle: (id: FocusToolId) => focusToolWindows.toggle(id, bounds, limit),
      open: (id: FocusToolId) => focusToolWindows.open(id, bounds, limit),
      close: focusToolWindows.close,
      closeAll: focusToolWindows.closeAll,
      focus: focusToolWindows.focus,
      minimize: focusToolWindows.minimize,
      toggleMaximized: focusToolWindows.toggleMaximized,
      move: (id: FocusToolId, x: number, y: number) => focusToolWindows.move(id, x, y, bounds),
      resize: (id: FocusToolId, width: number, height: number) => focusToolWindows.resize(id, width, height, bounds),
      tidy: () => focusToolWindows.tidy(bounds),
      keepFront: focusToolWindows.keepFront,
    }),
    [bounds, limit]
  );
}

export type ToolActions = ReturnType<typeof useToolActions>;

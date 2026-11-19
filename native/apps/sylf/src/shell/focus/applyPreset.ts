import type { StudySessionModel } from "@sylf/spaces";
import { audioEngine } from "../audio/engine";
import { focusPreferencesStore, type FocusPreset } from "./preferences";

export function applyFocusPresetWithRuntime(presetId: string, session: StudySessionModel): FocusPreset | null {
  const applied = focusPreferencesStore.applyPreset(presetId);
  if (!applied) return null;

  if (!session.state().active) {
    if (applied.customIntervals) session.setCustomIntervals(applied.customIntervals);
    if (applied.mode) session.setMode(applied.mode);
    if (applied.lengthMinutes !== undefined) session.setLength(applied.lengthMinutes);
  }

  if (applied.audioMix) {
    audioEngine.setMasterVolume(applied.audioMix.masterVolume);
    audioEngine.setMuted(applied.audioMix.muted);
    audioEngine.applyLayers(applied.audioMix.layers);
  }

  return applied;
}

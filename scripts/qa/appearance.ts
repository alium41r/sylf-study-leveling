/** QA entries set a look the way a person would: through the Aloft store. Never imported by production. */
import { getAloftStore } from "@/app/components/aloft/runtime";

export interface QaAppearance {
  mode?: string;
  accent?: string;
  background?: string;
  /** Kept for the harnesses' call sites; the store always persists. */
  persistLocal?: boolean;
}

/** `background` is the ground for the mode in use; the other mode's ground is derived by the store's own rules. */
export function applyAppearance({ mode = "dark", accent, background }: QaAppearance) {
  const store = getAloftStore();
  const polarity = mode === "light" ? "light" : "dark";
  store.setMode(polarity);
  store.tweak({
    ...(accent ? { accentHex: accent } : null),
    ...(background ? { [polarity === "light" ? "groundDay" : "groundNight"]: background } : null),
  });
}

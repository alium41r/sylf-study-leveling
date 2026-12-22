/**
 * Isolated QA entry for the celebrations. Never imported by production.
 *   ?sheet=starfall|gate|skybreak&level=26&t=0.5,1.2   one scene drawn at many moments
 *   ?cost=gate|skybreak|starfall&level=50&t=2,5&w=1918&h=1199   milliseconds per frame, also right when the window is covered
 *   ?play=starfall|skybreak&kind=level|rank&level=26    the real overlay over a stand-in page; &at=2.1 holds that moment
 *   …&measure=9                                         plays it for nine seconds and reports the frame timing
 *   ?card=1                                             the Appearance picker (its Play buttons need the app's provider, so they do nothing here)
 * Look: &mode=light|dark &preset=<id> &accent=%23rrggbb
 */
import { createRoot } from "react-dom/client";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { getAloftStore } from "@/app/components/aloft/runtime";
import { DEFAULT_PRESET_ID, THEME_PRESETS } from "@/lib/aloft";
import { applyAppearance } from "@/scripts/qa/appearance";
import { measure } from "./measure";
import { Play } from "./play";
import { sheet } from "./sheet";

const query = new URLSearchParams(location.search);
const hex = (value: string | null) => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined);
const preset = query.get("preset");
getAloftStore().selectTheme(preset && preset in THEME_PRESETS ? preset : DEFAULT_PRESET_ID);
applyAppearance({ mode: query.get("mode") === "light" ? "light" : "dark", accent: hex(query.get("accent")), background: hex(query.get("background")) });

const root = document.getElementById("root")!;
if (query.has("sheet") || query.has("cost")) void sheet(query, root);
else {
  createRoot(root).render(<AloftProvider><Play query={query} /></AloftProvider>);
  if (query.has("measure")) void measure(Number(query.get("measure")) || 6);
}

/** Isolated QA entry: the real Objectives screen inside the real providers and shell, with a fake in-page network. Never imported by production. */
// Must run before anything else can call fetch.
import "./fake-network";
import React from "react";
import { createRoot } from "react-dom/client";
import { NavigationProvider } from "@/mobile/src/adapters/navigation/NavigationContext";
import { ThemeProvider } from "@/app/components/ThemeProvider";
import { AuthProvider } from "@/app/components/AuthProvider";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { GlobalSystemWrapper } from "@/app/components/GlobalSystemWrapper";
import { SylfAppShell } from "@/app/components/SylfAppShell";
import GoalsScreen from "@/app/goals/components/GoalsScreen";
import { DEFAULT_PRESET_ID, THEME_PRESETS } from "@/lib/aloft";
import { SUPER_SIMPLE_STORAGE_KEY } from "@/lib/super-simple";
import { applyAppearance } from "@/scripts/qa/appearance";
import { getAloftStore } from "@/app/components/aloft/runtime";
import "@/app/globals.css";

// Look, from the address: ?mode=light|dark, ?preset=<id>, ?accent=%23rrggbb, ?background=%23rrggbb, ?simple=1.
// Every load starts from a known look (dark, the default theme) so a screenshot never depends on an earlier visit.
const query = new URLSearchParams(location.search);
const hex = (value: string | null) => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined);
const preset = query.get("preset");
if (preset && !(preset in THEME_PRESETS)) console.warn(`Unknown preset "${preset}". Known: ${Object.keys(THEME_PRESETS).join(", ")}`);
getAloftStore().selectTheme(preset && preset in THEME_PRESETS ? preset : DEFAULT_PRESET_ID);
applyAppearance({ mode: query.get("mode") === "light" ? "light" : "dark", accent: hex(query.get("accent")), background: hex(query.get("background")) });

const simple = query.get("simple") === "1";
try {
  localStorage.setItem(SUPER_SIMPLE_STORAGE_KEY, simple ? "1" : "0");
} catch {
  /* Storage blocked: the page stays in normal mode. */
}
if (simple) document.documentElement.setAttribute("data-simple", "on");
else document.documentElement.removeAttribute("data-simple");

createRoot(document.getElementById("root")!).render(
  <NavigationProvider initialPath="/goals">
    <AloftProvider>
      <ThemeProvider>
        <AuthProvider>
          <GlobalSystemWrapper>
            <SylfAppShell>
              <GoalsScreen />
            </SylfAppShell>
          </GlobalSystemWrapper>
        </AuthProvider>
      </ThemeProvider>
    </AloftProvider>
  </NavigationProvider>
);

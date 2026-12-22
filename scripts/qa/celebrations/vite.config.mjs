import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { DEFAULT_PRESET_ID, THEME_PRESETS, aloftFontFaceCss, compileTheme } from "../../../lib/aloft";
import { ALOFT_BOOT_SCRIPT } from "../../../lib/aloft/boot";

const root = path.resolve(import.meta.dirname, "../../..");
const fonts = path.join(root, "public/fonts");

/** The same first paint as the web layout, plus the /fonts files its @font-face rules point at. */
function shell() {
  const declarations = (mode) =>
    Object.entries(compileTheme(THEME_PRESETS[DEFAULT_PRESET_ID].axes, { mode }).vars).map(([name, value]) => `${name}:${value}`).join(";");
  return {
    name: "celebrations-qa-shell",
    transformIndexHtml: () => [
      { tag: "style", attrs: { id: "aloft-fonts" }, children: aloftFontFaceCss(), injectTo: "head-prepend" },
      { tag: "style", attrs: { id: "aloft-defaults" }, children: `html[data-surface-polarity="light"]{${declarations("light")}}html[data-surface-polarity="dark"]{${declarations("dark")}}`, injectTo: "head-prepend" },
      { tag: "script", attrs: { id: "sylf-theme-init" }, children: ALOFT_BOOT_SCRIPT, injectTo: "head-prepend" },
    ],
    configureServer(server) {
      server.middlewares.use("/fonts", (req, res, next) => {
        const file = path.join(fonts, decodeURIComponent((req.url || "").split("?")[0]));
        if (!file.startsWith(fonts) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("Content-Type", file.endsWith(".woff2") ? "font/woff2" : "font/ttf");
        res.end(readFileSync(file));
      });
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  publicDir: false,
  cacheDir: path.join(root, ".next/cache/celebrations-qa"),
  plugins: [react(), shell()],
  css: { postcss: { plugins: [] } },
  resolve: { alias: { "@": root } },
  server: { host: "127.0.0.1", port: 4392, strictPort: true, fs: { strict: false } },
});

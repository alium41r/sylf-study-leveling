import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/postcss";
import path from "node:path";
import { cpSync, existsSync, readFileSync, statSync } from "node:fs";
import { DEFAULT_PRESET_ID, THEME_PRESETS, aloftFontFaceCss, compileTheme } from "../../../lib/aloft";
import { ALOFT_BOOT_SCRIPT } from "../../../lib/aloft/boot";

const root = path.resolve(import.meta.dirname, "../../..");
const fonts = path.join(root, "public/fonts");
const outDir = "/private/tmp/claude-501/s/708880048251/scratchpad/objectives-qa";

/** The same first paint as the web layout (see aloftShellPlugin in mobile/vite.config.ts), plus the /fonts files the @font-face rules point at. */
function objectivesQaShell() {
  const declarations = (mode) =>
    Object.entries(compileTheme(THEME_PRESETS[DEFAULT_PRESET_ID].axes, { mode }).vars).map(([name, value]) => `${name}:${value}`).join(";");
  const serveFonts = (server) => {
    server.middlewares.use("/fonts", (req, res, next) => {
      const file = path.join(fonts, decodeURIComponent((req.url || "").split("?")[0]));
      if (!file.startsWith(fonts) || !existsSync(file) || !statSync(file).isFile()) return next();
      res.setHeader("Content-Type", file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".woff") ? "font/woff" : "font/ttf");
      res.end(readFileSync(file));
    });
  };
  return {
    name: "objectives-qa-shell",
    transformIndexHtml() {
      return [
        { tag: "style", attrs: { id: "aloft-fonts" }, children: aloftFontFaceCss(), injectTo: "head-prepend" },
        {
          tag: "style",
          attrs: { id: "aloft-defaults" },
          children: `html[data-surface-polarity="light"]{${declarations("light")}}html[data-surface-polarity="dark"]{${declarations("dark")}}`,
          injectTo: "head-prepend",
        },
        { tag: "script", attrs: { id: "sylf-theme-init" }, children: ALOFT_BOOT_SCRIPT, injectTo: "head-prepend" },
      ];
    },
    configureServer: serveFonts,
    configurePreviewServer: serveFonts,
    writeBundle() {
      cpSync(fonts, path.join(outDir, "fonts"), { recursive: true });
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  publicDir: false,
  plugins: [react(), objectivesQaShell()],
  css: {
    // This root sits below the repository's postcss.config.mjs; name Tailwind 4 and its source scan base explicitly.
    postcss: { plugins: [tailwindcss({ base: root })] },
  },
  resolve: {
    alias: {
      "@": root,
      "next/navigation": path.join(root, "mobile/src/adapters/navigation/next-navigation.tsx"),
      "next/link": path.join(root, "mobile/src/adapters/navigation/next-link.tsx"),
      "next/image": path.join(root, "mobile/src/adapters/navigation/next-image.tsx"),
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    target: "es2022",
  },
  server: { host: "127.0.0.1", port: 4391, strictPort: true, fs: { allow: [root] } },
  preview: { host: "127.0.0.1", port: 4391, strictPort: true },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { cpSync, existsSync, readFileSync } from "node:fs";
const root = path.resolve(import.meta.dirname, "../../..");
export default defineConfig({
  root: import.meta.dirname,
  publicDir: false,
  plugins: [
    react(),
    {
      name: "notes-pdf-qa-assets",
      // Dev mode (hand testing with ?fake): serve the pinned pdf.js assets the build copies.
      configureServer(server) {
        server.middlewares.use("/notes-pdf", (req, res, next) => {
          const file = path.join(root, "public/notes-pdf", decodeURIComponent((req.url || "").split("?")[0]));
          if (!file.startsWith(path.join(root, "public/notes-pdf")) || !existsSync(file)) return next();
          res.setHeader("Content-Type", file.endsWith(".mjs") ? "text/javascript" : "application/octet-stream");
          res.end(readFileSync(file));
        });
      },
      writeBundle() {
        cpSync(
          path.join(root, "public/notes-pdf"),
          "/private/tmp/sylf-notes-phase3-ui/notes-pdf",
          { recursive: true }
        );
      },
    },
  ],
  resolve: {
    alias: {
      "@": root,
      "next/navigation": path.join(
        root,
        "mobile/src/adapters/navigation/next-navigation.tsx"
      ),
      "next/link": path.join(
        root,
        "mobile/src/adapters/navigation/next-link.tsx"
      ),
      "next/image": path.join(
        root,
        "mobile/src/adapters/navigation/next-image.tsx"
      ),
    },
  },
  build: {
    outDir: "/private/tmp/sylf-notes-phase3-ui",
    emptyOutDir: true,
    target: "es2022",
  },
  server: { host: "127.0.0.1", port: 4390, strictPort: true },
  preview: { host: "127.0.0.1", port: 4390, strictPort: true },
});

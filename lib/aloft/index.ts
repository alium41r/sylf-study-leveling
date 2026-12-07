// Aloft, the Sylf design system's portable engine. Pure TypeScript: no DOM, React, storage or framework imports, so the
// same solver resolves a theme for the web app (app/components/aloft), Sylf Native (native/packages/design-system) and tests.
// Native consumes it in place through @sylf/shared; never copy these files.
export * from "./oklch";
export * from "./palette";
export * from "./axes";
export * from "./fonts";
export * from "./presets";
export * from "./preference";
export * from "./glass";
export * from "./store";
export * from "./lens";
export * from "./spring";
export * from "./css";
// The pre-paint script (./boot) is web-only and imported directly: the Native boundary check rejects browser globals.

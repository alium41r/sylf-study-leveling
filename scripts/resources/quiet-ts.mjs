/**
 * These scripts load the app's TypeScript modules in lib/ directly, which Node 22.18+ supports by stripping types. The
 * repository's package.json has no "type" field, so Node warns once per file that it re-parsed it as an ES module.
 * That is expected here; this hides only that warning. Import lib/ modules dynamically after calling it.
 */
export function quietTypeScriptImports() {
  const emitWarning = process.emitWarning.bind(process);
  process.emitWarning = (warning, ...rest) => {
    const code = typeof rest[0] === "object" ? rest[0]?.code : rest[1];
    if (code === "MODULE_TYPELESS_PACKAGE_JSON") return;
    emitWarning(warning, ...rest);
  };
}

/**
 * lib/ modules import each other without file extensions (`./types`) and through the `@/` alias, as the bundler allows.
 * Node needs both resolved, so this adds a resolve hook that tries `.ts`, `.tsx` and `/index.ts` and maps `@/` to the
 * repository root. Call it before importing lib/ modules.
 */
export async function resolveTypeScriptImports() {
  const { registerHooks } = await import("node:module");
  const { pathToFileURL, fileURLToPath } = await import("node:url");
  const { resolve: resolvePath, dirname } = await import("node:path");
  const root = pathToFileURL(resolvePath(dirname(fileURLToPath(import.meta.url)), "../..") + "/").href;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const spec = specifier.startsWith("@/") ? new URL(specifier.slice(2), root).href : specifier;
      const local = spec.startsWith(".") || spec.startsWith("file:");
      try {
        return nextResolve(spec, context);
      } catch (error) {
        if (!local || /\.[cm]?[jt]sx?$/.test(spec)) throw error;
        for (const suffix of [".ts", ".tsx", "/index.ts"]) {
          try { return nextResolve(spec + suffix, context); } catch { /* try the next form */ }
        }
        throw error;
      }
    },
  });
}

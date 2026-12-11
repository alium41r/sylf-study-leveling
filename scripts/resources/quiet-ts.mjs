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

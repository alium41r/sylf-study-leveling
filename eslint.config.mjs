import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import eslintConfigPrettier from "eslint-config-prettier";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  eslintConfigPrettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated or vendored output, and the independent development package.
    "dist/**",
    "mobile/dist/**",
    "tools/**",
    "documentation/**",
    "archive/**",
    "public/**",
    "android/**",
    "scratch/**",
    ".claude/**",
    // Sylf Native has its own workspace, dependencies and ESLint config.
    "native/**",
    ".dsh-presets/**",
    ".playwright-mcp/**",
  ]),
]);

export default eslintConfig;

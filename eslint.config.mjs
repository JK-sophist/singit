import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-test/**",
    ".next-review/**",
    ".next-dev/**",
    "src/generated/**",
    "var/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 외부 스킬 번들, 실행 산출물
    ".claude/**",
    ".run/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;

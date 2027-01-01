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
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Our link says when the page it leads to is on its way, and the one of Next does not.
  {
    files: ['src/**'],
    rules: { 'no-restricted-imports': ['error', { name: 'next/link', message: 'Use @/components/link.' }] },
  },
  // Repo artifacts and non-app content that must not be linted.
  { ignores: ['.next/**', '.next-local/**', 'node_modules/**', 'docs/**', 'scripts/**', 'coverage/**'] },
]);

export default eslintConfig;

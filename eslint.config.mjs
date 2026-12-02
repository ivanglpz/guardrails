import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { guardrailsConfig } from "./eslint/guardrails/config.mjs";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "catalog-assets/**", "planning/**", "eslint/guardrails/**", "scripts/**"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "no-console": "error",
      eqeqeq: "error",
    },
  },
  ...guardrailsConfig,
  { files: ["**/*.mjs"], ...tseslint.configs.disableTypeChecked },
);

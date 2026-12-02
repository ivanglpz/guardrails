import type { EslintSpec } from "../../js-ts/domain/catalog-specs.js";
import { own } from "../../js-ts/domain/catalog-specs.js";

const CONFIG_GLOBS: readonly string[] = ["**/config/**", "**/*.config.{ts,js,mjs,cjs}", "**/env.{ts,js,mjs}", "**/config.{ts,js,mjs}"];
const ENTRY_GLOBS: readonly string[] = ["**/cli.{ts,js,mjs}", "**/bin/**", "**/main.{ts,js,mjs}", "**/server.{ts,js,mjs}"];

export const NODE_SPECS: readonly EslintSpec[] = Object.freeze([
  {
    id: "env-through-config",
    title: "process.env is read only in config files",
    why: "Scattered environment reads make a missing variable fail late, in the first request; one config module fails at startup and lists what is missing.",
    rules: [{ name: own("env-through-config"), ignores: () => CONFIG_GLOBS, fix: "Read the variable once in a config module (`src/config.ts`, `src/config/*.ts`, `env.ts`), validate it there, and import the typed value.", probe: "export const url = process.env.DATABASE_URL;\n" }],
  },
  {
    id: "no-process-exit",
    title: "process.exit only at the entry point",
    why: "Exiting from deep code skips cleanup and makes the function impossible to test; return an error and let the entry point decide the exit code.",
    rules: [{ name: own("no-process-exit"), ignores: () => ENTRY_GLOBS, fix: "Return a Result or throw to the entry point (cli, main, server) and call `process.exit` there once.", probe: "export function stop() {\n  process.exit(1);\n}\n" }],
  },
  {
    id: "no-module-cache",
    title: "No mutable Map/Set at module level",
    why: "A module-level Map or Set is state shared by every request and session; it survives resets and leaks between tests.",
    rules: [{ name: own("no-module-cache"), fix: "Create the collection inside a factory (`createXCache()`) held by its owner, or type it `ReadonlyMap`/`ReadonlySet` if it never changes.", probe: "export const seen = new Set<string>();\n" }],
  },
]);

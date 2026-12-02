import { join } from "node:path";
import { GuardrailsError } from "../errors.js";
import type { Profile } from "../types.js";
import { exists, listDir, readJsonRecord, readText } from "../lib/fs.js";
import { run } from "../lib/exec.js";
import { isRecord } from "../lib/json.js";
import { HOOK_GLOBS, cleanVersion, findLooseDependencies, parseRemote, pickPackageManager, routeGlobsFor, sourceGlobsFor } from "./pure.js";

export const PROFILE_PATH = ".guardrails/profile.json";
const ESLINT_FLAT_CONFIGS = ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", "eslint.config.ts", "eslint.config.mts", "eslint.config.cts"];
const ESLINT_LEGACY_CONFIGS = [".eslintrc", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.yml", ".eslintrc.yaml"];
export const GUARDRAILS_CONFIG_IMPORT = "eslint/guardrails/config.mjs";

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function installedVersion(root: string, pkg: string, declared: string | undefined): string | null {
  const manifest = readJsonRecord(root, join("node_modules", pkg, "package.json").replaceAll("\\", "/"));
  const version = manifest?.["version"];
  return typeof version === "string" ? version : cleanVersion(declared);
}

function nextRouter(root: string): "app" | "pages" | null {
  if (exists(root, "src/app") || exists(root, "app")) return "app";
  if (exists(root, "src/pages") || exists(root, "pages")) return "pages";
  return null;
}

function reactCompilerOn(root: string, deps: Record<string, string>): boolean {
  if ("babel-plugin-react-compiler" in deps) return true;
  const config = ["next.config.ts", "next.config.mjs", "next.config.js"].map((file) => readText(root, file)).find((text) => text !== null);
  return config?.includes("reactCompiler") === true;
}

function baseBranchOf(root: string): string {
  const head = run("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], root);
  if (head.status === 0 && head.stdout.trim().startsWith("origin/")) return head.stdout.trim().slice("origin/".length);
  const local = ["main", "master"].find((name) => run("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${name}`], root).status === 0);
  return local ?? "main";
}

function gitInfo(root: string): Profile["git"] {
  const inside = run("git", ["rev-parse", "--git-dir"], root);
  if (inside.status !== 0) return { isRepo: false, hooksPath: null, baseBranch: "main", remote: null };
  const hooks = run("git", ["config", "--get", "core.hooksPath"], root);
  const value = hooks.stdout.trim();
  const origin = run("git", ["remote", "get-url", "origin"], root);
  return {
    isRepo: true,
    hooksPath: hooks.status === 0 && value !== "" ? value : null,
    baseBranch: baseBranchOf(root),
    remote: origin.status === 0 ? parseRemote(origin.stdout) : null,
  };
}

export function buildProfile(root: string): Profile {
  const pkg = readJsonRecord(root, "package.json");
  if (pkg === null) {
    throw new GuardrailsError("no-package-json", "no readable package.json in the target directory", {
      file: "package.json",
      fix: "Run guardrails from the repo root, or pass --cwd <repo-root>.",
    });
  }
  const deps = { ...stringRecord(pkg["dependencies"]), ...stringRecord(pkg["devDependencies"]) };
  const scripts = stringRecord(pkg["scripts"]);
  const topLevel = listDir(root, ".");
  const lockfiles = topLevel.filter((name) => ["pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "package-lock.json"].includes(name));
  const packageManagerField = typeof pkg["packageManager"] === "string" ? pkg["packageManager"] : null;

  const frameworkName = "next" in deps ? "next" : "react" in deps ? "react" : "none";
  const globs = sourceGlobsFor(topLevel);
  const tsconfig = readJsonRecord(root, "tsconfig.json");
  const compilerOptions = tsconfig !== null && isRecord(tsconfig["compilerOptions"]) ? tsconfig["compilerOptions"] : null;
  const strictValue = compilerOptions?.["strict"];
  const strict = typeof strictValue === "boolean" ? strictValue : tsconfig !== null && tsconfig["extends"] === undefined ? false : null;

  const flatConfig = ESLINT_FLAT_CONFIGS.find((file) => exists(root, file)) ?? null;
  const legacyConfig = ESLINT_LEGACY_CONFIGS.find((file) => exists(root, file)) ?? null;
  const eslintConfig = flatConfig ?? legacyConfig;
  const configText = flatConfig === null ? "" : (readText(root, flatConfig) ?? "");

  const workflows = listDir(root, ".github/workflows").filter((file) => /\.ya?ml$/.test(file));
  const loose = findLooseDependencies(pkg);

  return {
    version: 1,
    name: typeof pkg["name"] === "string" ? pkg["name"] : "unnamed",
    packageManager: pickPackageManager(lockfiles, packageManagerField),
    framework: {
      name: frameworkName,
      version: frameworkName === "none" ? null : installedVersion(root, frameworkName, deps[frameworkName]),
      router: frameworkName === "next" ? nextRouter(root) : null,
    },
    react: { version: installedVersion(root, "react", deps["react"]), compiler: reactCompilerOn(root, deps) },
    typescript: {
      present: "typescript" in deps || tsconfig !== null,
      version: installedVersion(root, "typescript", deps["typescript"]),
      tsconfig: tsconfig === null ? null : "tsconfig.json",
      strict,
    },
    eslint: {
      installed: exists(root, "node_modules/.bin/eslint"),
      version: installedVersion(root, "eslint", deps["eslint"]),
      config: eslintConfig,
      flat: flatConfig !== null,
      typescriptPlugin: ["typescript-eslint", "@typescript-eslint/eslint-plugin", "eslint-config-next"].some((name) => name in deps),
      typescriptEslintPackage: "typescript-eslint" in deps,
      guardrailsWired: configText.includes(GUARDRAILS_CONFIG_IMPORT),
    },
    libraries: { tanstackQuery: "@tanstack/react-query" in deps },
    tests: { runner: "vitest" in deps ? "vitest" : "jest" in deps ? "jest" : null },
    paths: { srcDir: globs.srcDir, featuresDir: exists(root, "src/features") ? "src/features" : null, sourceGlobs: globs.globs, routeGlobs: routeGlobsFor(frameworkName), hookGlobs: HOOK_GLOBS },
    scripts: { lint: "lint" in scripts, typecheck: "typecheck" in scripts, test: "test" in scripts },
    git: gitInfo(root),
    guardrails: { installed: "guardrails" in deps || exists(root, "node_modules/.bin/guardrails") },
    ci: { github: workflows.length > 0, workflows },
    claude: { dir: exists(root, ".claude"), settings: exists(root, ".claude/settings.json") },
    agentsMd: exists(root, "AGENTS.md"),
    exactDeps: { ok: loose.length === 0, loose },
  };
}

export function summarizeProfile(profile: Profile): string {
  const framework = profile.framework.name === "none" ? "no React/Next" : `${profile.framework.name} ${profile.framework.version ?? "?"}${profile.framework.router ? ` (${profile.framework.router} router)` : ""}`;
  return [
    `${profile.name}: ${framework}, ${profile.packageManager}`,
    `typescript: ${profile.typescript.present ? `${profile.typescript.version ?? "?"}, strict ${String(profile.typescript.strict)}` : "absent"}`,
    `eslint: ${profile.eslint.config ?? "no config"}${profile.eslint.flat ? "" : " (not flat config)"}${profile.eslint.installed ? "" : ", not installed"}`,
    `react compiler: ${profile.react.compiler ? "on" : "off"}, tanstack query: ${profile.libraries.tanstackQuery ? "yes" : "no"}`,
    `git hooks path: ${profile.git.hooksPath ?? "none"}, CI workflows: ${profile.ci.workflows.length}`,
    `exact deps: ${profile.exactDeps.ok ? "ok" : `${profile.exactDeps.loose.length} loose`}`,
  ].join("\n");
}

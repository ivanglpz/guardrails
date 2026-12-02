import { isRecord, objectAt } from "./json.js";
import type { JsonObject, Profile } from "./types.js";
import { HOOK_GLOBS, cleanVersion, findLooseDependencies, parseRemote, pickPackageManager, routeGlobsFor, sourceGlobsFor } from "./profile-pure.js";

export const GUARDRAILS_CONFIG_IMPORT = "eslint/guardrails/config.mjs";
export const ESLINT_FLAT_CONFIGS: readonly string[] = ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", "eslint.config.ts", "eslint.config.mts", "eslint.config.cts"];
const ESLINT_LEGACY_CONFIGS: readonly string[] = [".eslintrc", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.yml", ".eslintrc.yaml"];
const LOCKFILES: readonly string[] = ["pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "package-lock.json"];

export const PROBE_PATHS: readonly string[] = [
  "src", "app", "pages", "src/app", "src/pages", "src/features", "src/domain", "src/app", "src/infra",
  ".claude", ".claude/settings.json", "AGENTS.md", "scripts/check-exact-deps.mjs",
  "node_modules/.bin/eslint", "node_modules/.bin/guardrails", "node_modules/.bin/tsc",
  ...ESLINT_FLAT_CONFIGS, ...ESLINT_LEGACY_CONFIGS,
];

export const VERSION_PACKAGES: readonly string[] = ["next", "react", "typescript", "eslint"];

export interface GitFacts {
  readonly isRepo: boolean;
  readonly hooksPath: string | null;
  readonly baseBranch: string;
  readonly originUrl: string | null;
}

export interface Facts {
  readonly pkg: JsonObject | null;
  readonly tsconfig: JsonObject | null;
  readonly topLevel: readonly string[];
  readonly present: readonly string[];
  readonly versions: Readonly<Record<string, string>>;
  readonly eslintConfigText: string;
  readonly nextConfigText: string;
  readonly workflows: readonly string[];
  readonly git: GitFacts;
}

function stringRecord(value: unknown): Readonly<Record<string, string>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function frameworkOf(facts: Facts, deps: Readonly<Record<string, string>>): Profile["framework"] {
  const name = "next" in deps ? "next" : "react" in deps ? "react" : "none";
  const router = facts.present.includes("src/app") || facts.present.includes("app") ? "app" : facts.present.includes("src/pages") || facts.present.includes("pages") ? "pages" : null;
  return {
    name,
    version: name === "none" ? null : (facts.versions[name] ?? cleanVersion(deps[name])),
    router: name === "next" ? router : null,
  };
}

function typescriptOf(facts: Facts, deps: Readonly<Record<string, string>>): Profile["typescript"] {
  const options = facts.tsconfig === null ? null : objectAt(facts.tsconfig, "compilerOptions");
  const strictValue = options?.["strict"];
  const strict = typeof strictValue === "boolean" ? strictValue : facts.tsconfig !== null && facts.tsconfig["extends"] === undefined ? false : null;
  return {
    present: "typescript" in deps || facts.tsconfig !== null,
    version: facts.versions["typescript"] ?? cleanVersion(deps["typescript"]),
    tsconfig: facts.tsconfig === null ? null : "tsconfig.json",
    strict,
  };
}

function eslintOf(facts: Facts, deps: Readonly<Record<string, string>>): Profile["eslint"] {
  const flat = ESLINT_FLAT_CONFIGS.find((file) => facts.present.includes(file)) ?? null;
  const legacy = ESLINT_LEGACY_CONFIGS.find((file) => facts.present.includes(file)) ?? null;
  return {
    installed: facts.present.includes("node_modules/.bin/eslint"),
    version: facts.versions["eslint"] ?? cleanVersion(deps["eslint"]),
    config: flat ?? legacy,
    flat: flat !== null,
    typescriptPlugin: ["typescript-eslint", "@typescript-eslint/eslint-plugin", "eslint-config-next"].some((name) => name in deps),
    typescriptEslintPackage: "typescript-eslint" in deps,
    guardrailsWired: facts.eslintConfigText.includes(GUARDRAILS_CONFIG_IMPORT),
  };
}

function pathsOf(facts: Facts, framework: Profile["framework"]["name"]): Profile["paths"] {
  const globs = sourceGlobsFor(facts.topLevel);
  return {
    srcDir: globs.srcDir,
    featuresDir: facts.present.includes("src/features") ? "src/features" : null,
    layered: ["src/domain", "src/app", "src/infra"].every((dir) => facts.present.includes(dir)),
    sourceGlobs: globs.globs,
    routeGlobs: routeGlobsFor(framework),
    hookGlobs: HOOK_GLOBS,
  };
}

function gitOf(git: Facts["git"]): Profile["git"] {
  return {
    isRepo: git.isRepo,
    hooksPath: git.hooksPath,
    baseBranch: git.baseBranch,
    remote: git.originUrl === null ? null : parseRemote(git.originUrl),
  };
}

export function deriveProfile(facts: Facts, pkg: JsonObject): Profile {
  const deps = { ...stringRecord(pkg["dependencies"]), ...stringRecord(pkg["devDependencies"]) };
  const scripts = stringRecord(pkg["scripts"]);
  const framework = frameworkOf(facts, deps);
  const loose = findLooseDependencies(pkg);
  return {
    version: 1,
    name: typeof pkg["name"] === "string" ? pkg["name"] : "unnamed",
    packageManager: pickPackageManager(facts.topLevel.filter((name) => LOCKFILES.includes(name)), typeof pkg["packageManager"] === "string" ? pkg["packageManager"] : null),
    packageManagerPinned: typeof pkg["packageManager"] === "string",
    framework,
    react: { version: facts.versions["react"] ?? cleanVersion(deps["react"]), compiler: "babel-plugin-react-compiler" in deps || facts.nextConfigText.includes("reactCompiler") },
    typescript: typescriptOf(facts, deps),
    eslint: eslintOf(facts, deps),
    libraries: { tanstackQuery: "@tanstack/react-query" in deps },
    tests: { runner: "vitest" in deps ? "vitest" : "jest" in deps ? "jest" : null },
    paths: pathsOf(facts, framework.name),
    scripts: { lint: "lint" in scripts, typecheck: "typecheck" in scripts, test: "test" in scripts, build: "build" in scripts },
    git: gitOf(facts.git),
    guardrails: { installed: "guardrails" in deps || facts.present.includes("node_modules/.bin/guardrails") },
    ci: { github: facts.workflows.length > 0, workflows: facts.workflows },
    claude: { dir: facts.present.includes(".claude"), settings: facts.present.includes(".claude/settings.json") },
    agentsMd: facts.present.includes("AGENTS.md"),
    exactDeps: { ok: loose.length === 0, loose },
  };
}

function frameworkLabel(framework: Profile["framework"]): string {
  if (framework.name === "none") return "no React/Next";
  return `${framework.name} ${framework.version ?? "?"}${framework.router === null ? "" : ` (${framework.router} router)`}`;
}

function typescriptLabel(typescript: Profile["typescript"]): string {
  return typescript.present ? `${typescript.version ?? "?"}, strict ${String(typescript.strict)}` : "absent";
}

function eslintLabel(eslint: Profile["eslint"]): string {
  return `${eslint.config ?? "no config"}${eslint.flat ? "" : " (not flat config)"}${eslint.installed ? "" : ", not installed"}`;
}

export function summarizeProfile(profile: Profile): string {
  return [
    `${profile.name}: ${frameworkLabel(profile.framework)}, ${profile.packageManager}`,
    `typescript: ${typescriptLabel(profile.typescript)}`,
    `eslint: ${eslintLabel(profile.eslint)}`,
    `react compiler: ${profile.react.compiler ? "on" : "off"}, tanstack query: ${profile.libraries.tanstackQuery ? "yes" : "no"}`,
    `git hooks path: ${profile.git.hooksPath ?? "none"}, CI workflows: ${profile.ci.workflows.length}`,
    `exact deps: ${profile.exactDeps.ok ? "ok" : `${profile.exactDeps.loose.length} loose`}`,
  ].join("\n");
}

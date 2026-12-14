import type { Facts, Probe } from "../../../core/domain/facts.js";
import { isRecord, objectAt } from "../../../core/domain/json.js";
import type { JsonObject } from "../../../core/domain/types.js";
import type { JsTsData, LayerRule } from "./data.js";
import { HOOK_GLOBS, cleanVersion, findLooseDependencies, pickPackageManager, sourceRootsFor } from "./profile-pure.js";
import { testsLocation } from "../../../core/domain/config.js";

export const GUARDRAILS_CONFIG_IMPORT = "eslint/guardrails/config.mjs";
export const ESLINT_FLAT_CONFIGS: readonly string[] = ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", "eslint.config.ts", "eslint.config.mts", "eslint.config.cts"];
const ESLINT_LEGACY_CONFIGS: readonly string[] = [".eslintrc", ".eslintrc.json", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.yml", ".eslintrc.yaml"];
const LOCKFILES: readonly string[] = ["pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "package-lock.json"];
export const LAYERS_FILE = ".guardrails/layers.json";
const VERSION_PACKAGES: readonly string[] = ["typescript", "eslint"];

export const JS_TS_PROBE: Probe = {
  paths: [
    "src", "app", "pages", "src/features", "scripts/check-exact-deps.mjs", "node_modules/.bin/eslint", "node_modules/.bin/guardrails", "node_modules/.bin/tsc",
    ...LOCKFILES, ...ESLINT_FLAT_CONFIGS, ...ESLINT_LEGACY_CONFIGS,
  ],
  json: ["package.json", "tsconfig.json", LAYERS_FILE, ...VERSION_PACKAGES.map((name) => `node_modules/${name}/package.json`)],
  text: ESLINT_FLAT_CONFIGS,
  tree: [{ root: "src", depth: 3 }],
};

function stringRecord(value: unknown): Readonly<Record<string, string>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

export function installedVersion(facts: Facts, name: string): string | null {
  const version = facts.json[`node_modules/${name}/package.json`]?.["version"];
  return typeof version === "string" ? version : null;
}

function typescriptOf(facts: Facts, deps: Readonly<Record<string, string>>): JsTsData["typescript"] {
  const tsconfig = facts.json["tsconfig.json"];
  const options = tsconfig === undefined ? null : objectAt(tsconfig, "compilerOptions");
  const strictValue = options?.["strict"];
  const strict = typeof strictValue === "boolean" ? strictValue : tsconfig !== undefined && tsconfig["extends"] === undefined ? false : null;
  return {
    present: "typescript" in deps || tsconfig !== undefined,
    version: installedVersion(facts, "typescript") ?? cleanVersion(deps["typescript"]),
    tsconfig: tsconfig === undefined ? null : "tsconfig.json",
    strict,
  };
}

function eslintOf(facts: Facts, deps: Readonly<Record<string, string>>): JsTsData["eslint"] {
  const flat = ESLINT_FLAT_CONFIGS.find((file) => facts.present.includes(file)) ?? null;
  const legacy = ESLINT_LEGACY_CONFIGS.find((file) => facts.present.includes(file)) ?? null;
  const configText = flat === null ? "" : (facts.text[flat] ?? "");
  return {
    installed: facts.present.includes("node_modules/.bin/eslint"),
    version: installedVersion(facts, "eslint") ?? cleanVersion(deps["eslint"]),
    config: flat ?? legacy,
    flat: flat !== null,
    typescriptPlugin: ["typescript-eslint", "@typescript-eslint/eslint-plugin", "eslint-config-next"].some((name) => name in deps),
    typescriptEslintPackage: "typescript-eslint" in deps,
    guardrailsWired: configText.includes(GUARDRAILS_CONFIG_IMPORT),
  };
}

function layerRoots(tree: readonly string[]): readonly string[] {
  const roots = tree.filter((dir) => dir.endsWith("/domain")).map((dir) => dir.slice(0, -"/domain".length));
  return roots.filter((root) => tree.includes(`${root}/app`) && tree.includes(`${root}/infra`));
}

function layerRulesOf(facts: Facts): readonly LayerRule[] {
  const rules = facts.json[LAYERS_FILE]?.["forbid"];
  if (!Array.isArray(rules)) return [];
  return rules.flatMap((rule: unknown) => {
    if (!isRecord(rule)) return [];
    const { files, source, message } = rule;
    return typeof files === "string" && typeof source === "string" && typeof message === "string" ? [{ files, source, message }] : [];
  });
}

function tsconfigInclude(facts: Facts): readonly string[] {
  const include = facts.json["tsconfig.json"]?.["include"];
  return Array.isArray(include) ? (include as readonly unknown[]).filter((item): item is string => typeof item === "string") : [];
}

function pathsOf(facts: Facts): JsTsData["paths"] {
  const location = testsLocation(facts.config);
  const roots = sourceRootsFor({
    topLevel: facts.topLevel,
    codeDirs: facts.codeDirs,
    tsconfigInclude: tsconfigInclude(facts),
    expoRouter: "expo-router" in stringRecord({ ...stringRecord(facts.json["package.json"]?.["dependencies"]), ...stringRecord(facts.json["package.json"]?.["devDependencies"]) }),
    mirrorDir: location.kind === "mirror" ? location.dir : null,
  });
  return {
    srcDir: roots.srcDir,
    featuresDir: facts.present.includes("src/features") ? "src/features" : null,
    layerRoots: layerRoots(facts.tree),
    sourceRoots: roots.roots,
    sourceGlobs: roots.globs,
    routeGlobs: ["**/*.config.{ts,mjs,js,cjs,mts}"],
    hookGlobs: HOOK_GLOBS,
  };
}

export function deriveJsTs(facts: Facts): JsTsData {
  const pkg: JsonObject = facts.json["package.json"] ?? {};
  const deps = { ...stringRecord(pkg["dependencies"]), ...stringRecord(pkg["devDependencies"]) };
  const scripts = stringRecord(pkg["scripts"]);
  const loose = findLooseDependencies(pkg);
  return {
    name: typeof pkg["name"] === "string" ? pkg["name"] : "unnamed",
    packageManager: pickPackageManager(facts.topLevel.filter((name) => LOCKFILES.includes(name)), typeof pkg["packageManager"] === "string" ? pkg["packageManager"] : null),
    packageManagerPinned: typeof pkg["packageManager"] === "string",
    typescript: typescriptOf(facts, deps),
    eslint: eslintOf(facts, deps),
    dependencies: Object.keys(deps),
    tests: { runner: "vitest" in deps ? "vitest" : "jest" in deps ? "jest" : null },
    paths: pathsOf(facts),
    scripts: { lint: "lint" in scripts, typecheck: "typecheck" in scripts, test: "test" in scripts, build: "build" in scripts },
    guardrails: { installed: "@whil/guardrails" in deps || facts.present.includes("node_modules/.bin/guardrails") },
    exactDeps: { ok: loose.length === 0, loose, script: facts.present.includes("scripts/check-exact-deps.mjs") },
    layerRules: layerRulesOf(facts),
  };
}

export function describeJsTs(data: JsTsData): readonly string[] {
  return [
    `${data.name}: ${data.packageManager}, typescript ${data.typescript.present ? `${data.typescript.version ?? "?"}, strict ${String(data.typescript.strict)}` : "absent"}`,
    `eslint: ${data.eslint.config ?? "no config"}${data.eslint.flat ? "" : " (not flat config)"}${data.eslint.installed ? "" : ", not installed"}`,
    `exact deps: ${data.exactDeps.ok ? "ok" : `${data.exactDeps.loose.length} loose`}`,
  ];
}

export function dependenciesOf(facts: Facts): ReadonlySet<string> {
  const pkg: JsonObject = facts.json["package.json"] ?? {};
  return new Set([...Object.keys(stringRecord(pkg["dependencies"])), ...Object.keys(stringRecord(pkg["devDependencies"])), ...Object.keys(stringRecord(pkg["peerDependencies"]))]);
}

export function packageField(facts: Facts, field: string): unknown {
  return facts.json["package.json"]?.[field];
}

import { join } from "node:path";
import type { Check, Profile } from "../types.js";
import { readAsset } from "../lib/assets.js";
import { exists, readJsonRecord, writeIfAbsent } from "../lib/fs.js";
import { editJsonFile, objectAt } from "../lib/json-edit.js";
import { isRecord } from "../lib/json.js";
import { run } from "../lib/exec.js";
import { runTsc } from "../lib/tsc.js";
import { installDevCommand } from "../profile/pure.js";
import { outcome } from "./types.js";
import type { Constraint } from "./types.js";

export const STRICT_OPTIONS = {
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  noImplicitOverride: true,
  noImplicitReturns: true,
  noFallthroughCasesInSwitch: true,
} as const;

export function missingStrictOptions(compilerOptions: Record<string, unknown>): string[] {
  return Object.entries(STRICT_OPTIONS)
    .filter(([name, value]) => compilerOptions[name] !== value)
    .map(([name]) => name);
}

function compilerOptionsOf(root: string): Record<string, unknown> | null {
  const tsconfig = readJsonRecord(root, "tsconfig.json");
  return tsconfig === null ? null : objectAt(tsconfig, "compilerOptions");
}

export const tsStrictMax: Constraint = {
  id: "ts-strict-max",
  title: "tsconfig at maximum strictness",
  layer: "types",
  why: "strict plus noUncheckedIndexedAccess, exactOptionalPropertyTypes and noImplicitOverride turn whole classes of agent mistakes into compile errors.",
  notApplicable: (profile) => (profile.typescript.tsconfig === null ? "no tsconfig.json" : null),
  requires: () => [],
  isInstalled: ({ root }) => {
    const options = compilerOptionsOf(root);
    return options !== null && missingStrictOptions(options).length === 0;
  },
  install: ({ root }) => {
    const change = editJsonFile(root, "tsconfig.json", (value) => ({ ...value, compilerOptions: { ...objectAt(value, "compilerOptions"), ...STRICT_OPTIONS } }), false);
    return outcome([change], ["Stricter options can surface new type errors: run the typecheck and fix them at the source."]);
  },
  verify: ({ root }) => {
    const options = compilerOptionsOf(root);
    const missing = options === null ? Object.keys(STRICT_OPTIONS) : missingStrictOptions(options);
    const tsc = runTsc(root);
    return [
      { name: "tsconfig strict options", ok: missing.length === 0, detail: missing.length === 0 ? "all set" : `missing: ${missing.join(", ")}` },
      { name: "typecheck under the new options", ok: true, detail: tsc.ran ? `${tsc.diagnostics.length} type errors to fix (run guardrails check)` : `skipped: ${tsc.error ?? "tsc unavailable"}` },
    ];
  },
};

function missingScripts(profile: Profile): Record<string, string> {
  const wanted: Record<string, string> = {};
  if (!profile.scripts.typecheck && profile.typescript.present) wanted["typecheck"] = "tsc --noEmit";
  if (!profile.scripts.lint && profile.eslint.version !== null) wanted["lint"] = "eslint .";
  return wanted;
}

export const pkgScripts: Constraint = {
  id: "pkg-scripts",
  title: "package.json has lint and typecheck scripts",
  layer: "api",
  why: "Hooks, CI and the agent all call the same two scripts; one definition keeps them identical.",
  notApplicable: (profile) => (!profile.typescript.present && profile.eslint.version === null ? "no TypeScript and no ESLint to script" : null),
  requires: () => [],
  isInstalled: ({ profile }) => Object.keys(missingScripts(profile)).length === 0,
  install: ({ root, profile }) => {
    const wanted = missingScripts(profile);
    const change = editJsonFile(root, "package.json", (value) => ({ ...value, scripts: { ...objectAt(value, "scripts"), ...wanted } }), false);
    return outcome([change]);
  },
  verify: ({ root }) => {
    const scripts = readJsonRecord(root, "package.json")?.["scripts"];
    const present = isRecord(scripts) ? Object.keys(scripts) : [];
    return ["lint", "typecheck"].map((name): Check => ({ name: `script ${name}`, ok: present.includes(name), detail: present.includes(name) ? "present" : "missing" }));
  },
};

export const exactDeps: Constraint = {
  id: "exact-deps",
  title: "Dependencies pinned to exact versions",
  layer: "api",
  why: "An update must be an explicit change; ranges let an install silently change what runs.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, "scripts/check-exact-deps.mjs") && existsScript(root),
  install: ({ root, profile }) => {
    const copy = writeIfAbsent(root, "scripts/check-exact-deps.mjs", readAsset("scripts/check-exact-deps.mjs"), "exact-deps");
    const script = editJsonFile(root, "package.json", (value) => ({ ...value, scripts: { "check-exact-deps": "node scripts/check-exact-deps.mjs", ...objectAt(value, "scripts") } }), false);
    const notes = profile.exactDeps.ok ? [] : [`${profile.exactDeps.loose.length} dependencies use ranges; pin them: ${installDevCommand(profile.packageManager, ["<pkg>@<exact version>"])}`];
    return outcome([copy, script], notes);
  },
  verify: ({ root }) => {
    const result = run("node", [join(root, "scripts", "check-exact-deps.mjs")], root);
    return [{ name: "check-exact-deps runs", ok: result.status === 0 || result.status === 1, detail: result.status === 0 ? "no loose dependencies" : "script works; loose dependencies listed by guardrails check" }];
  },
};

function existsScript(root: string): boolean {
  const scripts = readJsonRecord(root, "package.json")?.["scripts"];
  return isRecord(scripts) && typeof scripts["check-exact-deps"] === "string";
}

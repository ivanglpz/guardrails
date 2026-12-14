import { isRecord } from "../../../core/domain/json.js";
import type { Profile } from "../../../core/domain/types.js";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

export interface LayerRule {
  readonly files: string;
  readonly source: string;
  readonly message: string;
}

export interface JsTsData {
  readonly name: string;
  readonly packageManager: PackageManager;
  readonly packageManagerPinned: boolean;
  readonly typescript: { readonly present: boolean; readonly version: string | null; readonly tsconfig: string | null; readonly strict: boolean | null };
  readonly eslint: {
    readonly installed: boolean;
    readonly version: string | null;
    readonly config: string | null;
    readonly flat: boolean;
    readonly typescriptPlugin: boolean;
    readonly typescriptEslintPackage: boolean;
    readonly guardrailsWired: boolean;
  };
  readonly dependencies: readonly string[];
  readonly tests: { readonly runner: "vitest" | "jest" | null };
  readonly paths: {
    readonly srcDir: string | null;
    readonly featuresDir: string | null;
    readonly layerRoots: readonly string[];
    readonly sourceRoots: readonly string[];
    readonly sourceGlobs: readonly string[];
    readonly routeGlobs: readonly string[];
    readonly hookGlobs: readonly string[];
  };
  readonly scripts: { readonly lint: boolean; readonly typecheck: boolean; readonly test: boolean; readonly build: boolean };
  readonly guardrails: { readonly installed: boolean };
  readonly exactDeps: { readonly ok: boolean; readonly loose: readonly string[]; readonly script: boolean };
  readonly layerRules: readonly LayerRule[];
}

export const EMPTY_JS_TS: JsTsData = {
  name: "unnamed",
  packageManager: "npm",
  packageManagerPinned: false,
  typescript: { present: false, version: null, tsconfig: null, strict: null },
  eslint: { installed: false, version: null, config: null, flat: false, typescriptPlugin: false, typescriptEslintPackage: false, guardrailsWired: false },
  dependencies: [],
  tests: { runner: null },
  paths: { srcDir: null, featuresDir: null, layerRoots: [], sourceRoots: [], sourceGlobs: [], routeGlobs: [], hookGlobs: [] },
  scripts: { lint: false, typecheck: false, test: false, build: false },
  guardrails: { installed: false },
  exactDeps: { ok: true, loose: [], script: false },
  layerRules: [],
};

function isJsTsData(value: unknown): value is JsTsData {
  return isRecord(value) && typeof value["packageManager"] === "string" && isRecord(value["paths"]) && isRecord(value["eslint"]) && isRecord(value["scripts"]);
}

export function jsTs(profile: Profile): JsTsData {
  const value = profile.stack["js-ts"];
  return isJsTsData(value) ? value : EMPTY_JS_TS;
}

export function hasDependency(profile: Profile, name: string): boolean {
  return jsTs(profile).dependencies.includes(name);
}

function globsOf(profile: Profile, key: "routeGlobs" | "hookGlobs"): readonly string[] {
  return Object.values(profile.stack).flatMap((entry) => {
    const value = entry[key];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  });
}

export const routeGlobsOf = (profile: Profile): readonly string[] => [...jsTs(profile).paths.routeGlobs, ...globsOf(profile, "routeGlobs")];
export const hookGlobsOf = (profile: Profile): readonly string[] => [...jsTs(profile).paths.hookGlobs, ...globsOf(profile, "hookGlobs")];
export const isActive = (profile: Profile, id: string): boolean => profile.packs.some((pack) => pack.id === id);

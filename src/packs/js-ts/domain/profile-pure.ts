import type { PackageManager } from "./data.js";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;
const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const PROTOCOL_VERSION = /^(workspace|link|file|npm|catalog):/;
const ROOT_SOURCE_DIRS = ["app", "pages", "components", "lib", "hooks", "utils"] as const;

export const HOOK_GLOBS: readonly string[] = Object.freeze(["**/hooks/**", "**/use*.{ts,tsx}"]);

export function findLooseDependencies(pkg: Readonly<Record<string, unknown>>): readonly string[] {
  return DEPENDENCY_FIELDS.flatMap((field) => {
    const group = pkg[field];
    if (typeof group !== "object" || group === null) return [];
    return Object.entries(group as Readonly<Record<string, unknown>>)
      .filter(([, range]) => typeof range === "string" && !EXACT_VERSION.test(range) && !PROTOCOL_VERSION.test(range))
      .map(([name, range]) => `${field}.${name}@${String(range)}`);
  });
}

export function pickPackageManager(lockfiles: readonly string[], packageManagerField: string | null): PackageManager {
  if (lockfiles.includes("pnpm-lock.yaml")) return "pnpm";
  if (lockfiles.includes("yarn.lock")) return "yarn";
  if (lockfiles.includes("bun.lock") || lockfiles.includes("bun.lockb")) return "bun";
  if (lockfiles.includes("package-lock.json")) return "npm";
  const named = packageManagerField?.split("@")[0];
  return named === "pnpm" || named === "yarn" || named === "bun" ? named : "npm";
}

export function cleanVersion(range: string | undefined): string | null {
  return range === undefined ? null : (/\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?/.exec(range)?.[0] ?? null);
}

export function sourceGlobsFor(topLevelDirs: readonly string[]): { readonly srcDir: string | null; readonly globs: readonly string[] } {
  if (topLevelDirs.includes("src")) return { srcDir: "src", globs: ["src/**/*.{ts,tsx}"] };
  return { srcDir: null, globs: ROOT_SOURCE_DIRS.filter((dir) => topLevelDirs.includes(dir)).map((dir) => `${dir}/**/*.{ts,tsx}`) };
}

export function packageRunCommand(pm: PackageManager, script: string): string {
  return pm === "npm" ? `npm run ${script}` : `${pm} run ${script}`;
}

const INSTALL_DEV: Readonly<Record<PackageManager, string>> = Object.freeze({
  pnpm: "pnpm add -D --save-exact",
  yarn: "yarn add -D --exact",
  bun: "bun add -d --exact",
  npm: "npm install -D --save-exact",
});

export function installDevCommand(pm: PackageManager, packages: readonly string[]): string {
  return `${INSTALL_DEV[pm]} ${packages.join(" ")}`;
}

export function execCommand(pm: PackageManager, bin: string, args: string): string {
  const prefix: Readonly<Record<PackageManager, string>> = { pnpm: "pnpm exec", yarn: "yarn", bun: "bun x", npm: "npx --no-install" };
  return `${prefix[pm]} ${bin} ${args}`;
}

export const NON_SOURCE_DIRS: readonly string[] = ["tests", "test", "__tests__", "e2e", "scripts", "docs", "eslint", "catalog-assets", "node_modules", "dist", "build", "out", "coverage", "ios", "android", "pods", "Pods"];

export interface RootsInput {
  readonly topLevel: readonly string[];
  readonly codeDirs: readonly string[];
  readonly tsconfigInclude: readonly string[];
  readonly expoRouter: boolean;
  readonly mirrorDir: string | null;
}

const topSegment = (entry: string): string | null => {
  const clean = entry.replace(/^\.\//, "");
  const first = clean.split("/")[0] ?? "";
  return first === "" || /[*?{[]/.test(first) || first.startsWith(".") ? null : first;
};

export function sourceRootsFor(input: RootsInput): { readonly srcDir: string | null; readonly roots: readonly string[]; readonly globs: readonly string[] } {
  const usable = (dir: string): boolean => input.topLevel.includes(dir) && !NON_SOURCE_DIRS.includes(dir) && !dir.startsWith(".") && dir !== input.mirrorDir?.split("/")[0];
  const tsconfig = input.tsconfigInclude.flatMap((entry) => {
    const dir = topSegment(entry);
    return dir === null || !input.topLevel.includes(dir) ? [] : [dir];
  });
  const legacy = input.topLevel.includes("src") ? ["src"] : ROOT_SOURCE_DIRS.filter((dir) => input.topLevel.includes(dir));
  const router = input.expoRouter && input.topLevel.includes("app") ? ["app"] : [];
  const roots = [...new Set([...legacy, ...router, ...tsconfig.filter((dir) => input.codeDirs.includes(dir)), ...input.codeDirs])].filter(usable);
  return { srcDir: input.topLevel.includes("src") ? "src" : null, roots, globs: roots.map((dir) => `${dir}/**/*.{ts,tsx}`) };
}

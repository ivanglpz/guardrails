import type { PackageManager } from "./types.js";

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

export function routeGlobsFor(framework: "next" | "react" | "none"): readonly string[] {
  const configs = ["**/*.config.{ts,mjs,js,cjs,mts}"];
  if (framework !== "next") return configs;
  return [
    ...configs,
    "**/app/**/{page,layout,loading,error,global-error,not-found,template,default,route}.{ts,tsx}",
    "**/pages/**",
    "**/{middleware,proxy,instrumentation}.{ts,js}",
  ];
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

export function parseRemote(url: string): { readonly owner: string; readonly repo: string } | null {
  const match = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim());
  return match === null ? null : { owner: match[1] ?? "", repo: match[2] ?? "" };
}

import type { PackageManager } from "../types.js";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;
const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const PROTOCOL_VERSION = /^(workspace|link|file|npm|catalog):/;

export function findLooseDependencies(pkg: Record<string, unknown>): string[] {
  return DEPENDENCY_FIELDS.flatMap((field) => {
    const group = pkg[field];
    if (typeof group !== "object" || group === null) return [];
    return Object.entries(group as Record<string, unknown>)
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
  if (named === "pnpm" || named === "yarn" || named === "bun") return named;
  return "npm";
}

export function cleanVersion(range: string | undefined): string | null {
  if (range === undefined) return null;
  const match = /\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?/.exec(range);
  return match ? match[0] : null;
}

export function sourceGlobsFor(topLevelDirs: readonly string[]): { srcDir: string | null; globs: string[] } {
  if (topLevelDirs.includes("src")) return { srcDir: "src", globs: ["src/**/*.{ts,tsx}"] };
  const roots = ["app", "pages", "components", "lib", "hooks", "utils"].filter((dir) => topLevelDirs.includes(dir));
  return { srcDir: null, globs: roots.map((dir) => `${dir}/**/*.{ts,tsx}`) };
}

export function routeGlobsFor(framework: "next" | "react" | "none"): string[] {
  const configs = ["**/*.config.{ts,mjs,js,cjs,mts}"];
  if (framework !== "next") return configs;
  return [
    ...configs,
    "**/app/**/{page,layout,loading,error,global-error,not-found,template,default,route}.{ts,tsx}",
    "**/pages/**",
    "**/{middleware,proxy,instrumentation}.{ts,js}",
  ];
}

export const HOOK_GLOBS = ["**/hooks/**", "**/use*.{ts,tsx}"];

export function packageRunCommand(pm: PackageManager, script: string): string {
  return pm === "npm" ? `npm run ${script}` : `${pm} run ${script}`;
}

export function installDevCommand(pm: PackageManager, packages: readonly string[]): string {
  const list = packages.join(" ");
  if (pm === "pnpm") return `pnpm add -D --save-exact ${list}`;
  if (pm === "yarn") return `yarn add -D --exact ${list}`;
  if (pm === "bun") return `bun add -d --exact ${list}`;
  return `npm install -D --save-exact ${list}`;
}

export function parseRemote(url: string): { owner: string; repo: string } | null {
  const match = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim());
  if (match === null) return null;
  return { owner: match[1] ?? "", repo: match[2] ?? "" };
}

export function execCommand(pm: PackageManager, bin: string, args: string): string {
  if (pm === "pnpm") return `pnpm exec ${bin} ${args}`;
  if (pm === "yarn") return `yarn ${bin} ${args}`;
  if (pm === "bun") return `bun x ${bin} ${args}`;
  return `npx --no-install ${bin} ${args}`;
}

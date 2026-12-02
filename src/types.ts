export type ExitCode = 0 | 1 | 2 | 3 | 4;

export const EXIT = { ok: 0, findings: 1, usage: 2, precondition: 3, verify: 4 } as const;

export type ErrorCode =
  | "usage"
  | "unknown-constraint"
  | "no-package-json"
  | "not-applicable"
  | "conflict"
  | "missing-dependency"
  | "unsupported-config"
  | "invalid-name"
  | "verify-failed";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

export interface Profile {
  version: 1;
  name: string;
  packageManager: PackageManager;
  framework: { name: "next" | "react" | "none"; version: string | null; router: "app" | "pages" | null };
  react: { version: string | null; compiler: boolean };
  typescript: { present: boolean; version: string | null; tsconfig: string | null; strict: boolean | null };
  eslint: {
    installed: boolean;
    version: string | null;
    config: string | null;
    flat: boolean;
    typescriptPlugin: boolean;
    typescriptEslintPackage: boolean;
    guardrailsWired: boolean;
  };
  libraries: { tanstackQuery: boolean };
  tests: { runner: "vitest" | "jest" | null };
  paths: { srcDir: string | null; featuresDir: string | null; sourceGlobs: string[]; routeGlobs: string[]; hookGlobs: string[] };
  scripts: { lint: boolean; typecheck: boolean; test: boolean };
  git: { isRepo: boolean; hooksPath: string | null; baseBranch: string; remote: { owner: string; repo: string } | null };
  guardrails: { installed: boolean };
  ci: { github: boolean; workflows: string[] };
  claude: { dir: boolean; settings: boolean };
  agentsMd: boolean;
  exactDeps: { ok: boolean; loose: string[] };
}

export interface Change {
  path: string;
  action: "created" | "updated" | "unchanged";
}

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Requirement {
  pkg: string;
  reason: string;
}

export interface CommandResult {
  exit: ExitCode;
  data: Record<string, unknown>;
  text: string;
}

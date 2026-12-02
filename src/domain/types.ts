import type { ExitCode } from "./errors.js";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

export type JsonObject = Readonly<Record<string, unknown>>;

export interface Profile {
  readonly version: 1;
  readonly name: string;
  readonly packageManager: PackageManager;
  readonly packageManagerPinned: boolean;
  readonly framework: { readonly name: "next" | "react" | "none"; readonly version: string | null; readonly router: "app" | "pages" | null };
  readonly react: { readonly version: string | null; readonly compiler: boolean };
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
  readonly libraries: { readonly tanstackQuery: boolean };
  readonly tests: { readonly runner: "vitest" | "jest" | null };
  readonly paths: {
    readonly srcDir: string | null;
    readonly featuresDir: string | null;
    readonly layered: boolean;
    readonly sourceGlobs: readonly string[];
    readonly routeGlobs: readonly string[];
    readonly hookGlobs: readonly string[];
  };
  readonly scripts: { readonly lint: boolean; readonly typecheck: boolean; readonly test: boolean; readonly build: boolean };
  readonly git: {
    readonly isRepo: boolean;
    readonly hooksPath: string | null;
    readonly baseBranch: string;
    readonly remote: { readonly owner: string; readonly repo: string } | null;
  };
  readonly guardrails: { readonly installed: boolean };
  readonly ci: { readonly github: boolean; readonly workflows: readonly string[] };
  readonly claude: { readonly dir: boolean; readonly settings: boolean };
  readonly agentsMd: boolean;
  readonly exactDeps: { readonly ok: boolean; readonly loose: readonly string[] };
}

export interface Change {
  readonly path: string;
  readonly action: "created" | "updated" | "unchanged";
}

export interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface Requirement {
  readonly pkg: string;
  readonly reason: string;
}

export interface CommandOutput {
  readonly exit: ExitCode;
  readonly data: JsonObject;
  readonly text: string;
}

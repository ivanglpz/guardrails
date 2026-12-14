import type { GuardrailsConfig } from "./config.js";
import type { ExitCode } from "./errors.js";

export type JsonObject = Readonly<Record<string, unknown>>;

export interface ActivePack {
  readonly id: string;
  readonly confidence: number;
  readonly evidence: readonly string[];
}

export interface Profile {
  readonly version: 2;
  readonly name: string;
  readonly packs: readonly ActivePack[];
  readonly stack: Readonly<Record<string, JsonObject>>;
  readonly git: {
    readonly isRepo: boolean;
    readonly hooksPath: string | null;
    readonly baseBranch: string;
    readonly remote: { readonly owner: string; readonly repo: string } | null;
  };
  readonly ci: { readonly github: boolean; readonly workflows: readonly string[] };
  readonly claude: { readonly dir: boolean; readonly settings: boolean };
  readonly agentsMd: boolean;
  readonly config: GuardrailsConfig;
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

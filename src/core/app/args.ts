import { parseArgs } from "node:util";
import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { err, fromThrowing, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";

export const COMMANDS = ["detect", "plan", "apply", "check", "ratchet", "add-rule", "audit", "agents-md", "self-check", "init", "learn", "pr-status", "pr-repair"] as const;
export type CommandName = (typeof COMMANDS)[number];

export interface ParsedArgs {
  readonly command: CommandName | "help";
  readonly positionals: readonly string[];
  readonly flags: Readonly<Record<string, string | boolean | undefined>>;
  readonly json: boolean;
  readonly cwd: string;
}

const OPTIONS = {
  json: { type: "boolean" },
  cwd: { type: "string" },
  help: { type: "boolean", short: "h" },
  "fail-on-gaps": { type: "boolean" },
  "dry-run": { type: "boolean" },
  owner: { type: "string" },
  execute: { type: "boolean" },
  offline: { type: "boolean" },
  "open-issue": { type: "boolean" },
  shard: { type: "string" },
  from: { type: "string" },
  message: { type: "string" },
  selector: { type: "string" },
  bad: { type: "string" },
  good: { type: "string" },
  files: { type: "string" },
  promote: { type: "boolean" },
  pack: { type: "string" },
  install: { type: "boolean" },
  pr: { type: "string" },
  wait: { type: "boolean" },
  comment: { type: "boolean" },
  ignore: { type: "string" },
  "ignore-pending": { type: "boolean" },
  "counts-out": { type: "string" },
  "no-cache": { type: "boolean" },
  "lock-timeout": { type: "string" },
} as const;

const isCommand = (value: string): value is CommandName => (COMMANDS as readonly string[]).includes(value);

export function parseCli(argv: readonly string[], defaultCwd: string): Result<ParsedArgs, AppError> {
  const parsed = fromThrowing(
    () => parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true, strict: true }),
    (cause) => appError("usage", cause instanceof Error ? cause.message : "invalid arguments", { fix: "Run `guardrails --help` for the commands and flags." }),
  );
  if (!parsed.ok) return parsed;
  const [first, ...rest] = parsed.value.positionals;
  const base = { positionals: rest, flags: { ...parsed.value.values }, json: parsed.value.values.json === true, cwd: parsed.value.values.cwd ?? defaultCwd };
  if (first === undefined || parsed.value.values.help === true) return ok({ ...base, command: "help", positionals: [] });
  return isCommand(first) ? ok({ ...base, command: first }) : err(appError("usage", `unknown command "${first}"`, { fix: `Use one of: ${COMMANDS.join(", ")}.` }));
}

export function flagString(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags[name];
  return typeof value === "string" ? value : undefined;
}

export const flagBool = (args: ParsedArgs, name: string): boolean => args.flags[name] === true;

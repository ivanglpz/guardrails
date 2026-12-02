import { parseArgs } from "node:util";
import { GuardrailsError } from "./errors.js";

export const COMMANDS = ["detect", "plan", "apply", "check", "add-rule", "audit", "agents-md"] as const;
export type CommandName = (typeof COMMANDS)[number];

export interface ParsedArgs {
  command: CommandName | "help";
  positionals: string[];
  flags: Record<string, string | boolean | undefined>;
  json: boolean;
  cwd: string;
}

const OPTIONS = {
  json: { type: "boolean" },
  cwd: { type: "string" },
  help: { type: "boolean", short: "h" },
  "fail-on-gaps": { type: "boolean" },
  "dry-run": { type: "boolean" },
  owner: { type: "string" },
  execute: { type: "boolean" },
  from: { type: "string" },
  message: { type: "string" },
  selector: { type: "string" },
  bad: { type: "string" },
  good: { type: "string" },
  files: { type: "string" },
  promote: { type: "boolean" },
} as const;

function isCommand(value: string): value is CommandName {
  return (COMMANDS as readonly string[]).includes(value);
}

export function parseCli(argv: readonly string[], defaultCwd: string): ParsedArgs {
  const parsed = (() => {
    try {
      return parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true, strict: true });
    } catch (error) {
      throw new GuardrailsError("usage", error instanceof Error ? error.message : "invalid arguments", {
        fix: "Run `guardrails --help` for the commands and flags.",
      });
    }
  })();
  const [first, ...rest] = parsed.positionals;
  const flags: ParsedArgs["flags"] = { ...parsed.values };
  const base = { positionals: rest, flags, json: parsed.values.json === true, cwd: parsed.values.cwd ?? defaultCwd };
  if (first === undefined || parsed.values.help === true) return { ...base, command: "help", positionals: [] };
  if (!isCommand(first)) {
    throw new GuardrailsError("usage", `unknown command "${first}"`, { fix: `Use one of: ${COMMANDS.join(", ")}.` });
  }
  return { ...base, command: first };
}

export function flagString(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags[name];
  return typeof value === "string" ? value : undefined;
}

export function flagBool(args: ParsedArgs, name: string): boolean {
  return args.flags[name] === true;
}

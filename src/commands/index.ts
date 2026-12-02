import type { ParsedArgs } from "../args.js";
import { GuardrailsError } from "../errors.js";
import type { CommandResult } from "../types.js";
import { detectCommand } from "./detect.js";

export function runCommand(args: ParsedArgs): Promise<CommandResult> {
  if (args.command === "detect") return Promise.resolve(detectCommand(args.cwd));
  return Promise.reject(new GuardrailsError("usage", `command "${args.command}" is not implemented yet`, { fix: "Update guardrails." }));
}

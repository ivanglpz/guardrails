import type { ParsedArgs } from "../args.js";
import { GuardrailsError } from "../errors.js";
import type { CommandResult } from "../types.js";

export function runCommand(args: ParsedArgs): Promise<CommandResult> {
  return Promise.reject(new GuardrailsError("usage", `command "${args.command}" is not implemented yet`, { fix: "Update guardrails." }));
}

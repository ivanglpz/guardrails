import type { ParsedArgs } from "../args.js";
import { GuardrailsError } from "../errors.js";
import type { CommandResult } from "../types.js";
import { applyCommand } from "./apply.js";
import { detectCommand } from "./detect.js";
import { planCommand } from "./plan.js";

export function runCommand(args: ParsedArgs): Promise<CommandResult> {
  if (args.command === "detect") return Promise.resolve(detectCommand(args.cwd));
  if (args.command === "plan") return Promise.resolve(planCommand(args));
  if (args.command === "apply") return Promise.resolve(applyCommand(args));
  return Promise.reject(new GuardrailsError("usage", `command "${args.command}" is not implemented yet`, { fix: "Update guardrails." }));
}

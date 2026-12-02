import type { ParsedArgs } from "../args.js";
import { GuardrailsError } from "../errors.js";
import type { CommandResult } from "../types.js";
import { addRuleCommand } from "./add-rule.js";
import { applyCommand } from "./apply.js";
import { auditCommand } from "./audit.js";
import { checkCommand } from "./check.js";
import { detectCommand } from "./detect.js";
import { planCommand } from "./plan.js";

export function runCommand(args: ParsedArgs): Promise<CommandResult> {
  if (args.command === "detect") return Promise.resolve(detectCommand(args.cwd));
  if (args.command === "plan") return Promise.resolve(planCommand(args));
  if (args.command === "apply") return Promise.resolve(applyCommand(args));
  if (args.command === "check") return Promise.resolve(checkCommand(args));
  if (args.command === "add-rule") return Promise.resolve(addRuleCommand(args));
  if (args.command === "audit") return Promise.resolve(auditCommand(args));
  return Promise.reject(new GuardrailsError("usage", `command "${args.command}" is not implemented yet`, { fix: "Update guardrails." }));
}

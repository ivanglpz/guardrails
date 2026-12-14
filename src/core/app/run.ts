import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { err } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { CommandOutput } from "../domain/types.js";
import type { Pack } from "../domain/pack.js";
import type { ParsedArgs } from "./args.js";
import { addRuleCommand } from "./commands/add-rule.js";
import { agentsMdCommand } from "./commands/agents-md.js";
import { applyCommand } from "./commands/apply.js";
import { auditCommand } from "./commands/audit.js";
import { checkCommand } from "./commands/check.js";
import { detectCommand } from "./commands/detect.js";
import { prRepairCommand, prStatusCommand } from "./commands/pr-status.js";
import { planCommand } from "./commands/plan.js";
import { ratchetCommand } from "./commands/ratchet.js";
import { initCommand } from "./commands/init.js";
import { learnCommand } from "./commands/learn.js";
import { selfCheckCommand } from "./commands/self-check.js";

type Handler = (args: ParsedArgs, registry: readonly Pack[]) => Result<CommandOutput, AppError> | Promise<Result<CommandOutput, AppError>>;

const HANDLERS: Readonly<Record<Exclude<ParsedArgs["command"], "help">, Handler>> = {
  detect: (args, registry) => detectCommand(args.cwd, registry),
  plan: planCommand,
  apply: applyCommand,
  check: checkCommand,
  ratchet: ratchetCommand,
  "add-rule": addRuleCommand,
  audit: auditCommand,
  "agents-md": (args, registry) => agentsMdCommand(args.cwd, registry),
  "self-check": selfCheckCommand,
  init: initCommand,
  learn: learnCommand,
  "pr-status": prStatusCommand,
  "pr-repair": prRepairCommand,
};

export async function runCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  if (args.command === "help") return err(appError("usage", "help is handled by the CLI entry point", { fix: "Run `guardrails --help`." }));
  return HANDLERS[args.command](args, registry);
}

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
import { planCommand } from "./commands/plan.js";
import { selfCheckCommand } from "./commands/self-check.js";

export async function runCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  switch (args.command) {
    case "detect":
      return detectCommand(args.cwd, registry);
    case "plan":
      return planCommand(args, registry);
    case "apply":
      return applyCommand(args, registry);
    case "check":
      return checkCommand(args, registry);
    case "add-rule":
      return addRuleCommand(args, registry);
    case "audit":
      return auditCommand(args, registry);
    case "agents-md":
      return agentsMdCommand(args.cwd, registry);
    case "self-check":
      return selfCheckCommand(args, registry);
    case "help":
      return err(appError("usage", "help is handled by the CLI entry point", { fix: "Run `guardrails --help`." }));
  }
}

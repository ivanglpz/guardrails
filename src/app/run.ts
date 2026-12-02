import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { err } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { CommandOutput } from "../domain/types.js";
import type { ParsedArgs } from "./args.js";
import { addRuleCommand } from "./commands/add-rule.js";
import { agentsMdCommand } from "./commands/agents-md.js";
import { applyCommand } from "./commands/apply.js";
import { auditCommand } from "./commands/audit.js";
import { checkCommand } from "./commands/check.js";
import { detectCommand } from "./commands/detect.js";
import { planCommand } from "./commands/plan.js";
import { selfCheckCommand } from "./commands/self-check.js";

export async function runCommand(args: ParsedArgs): Promise<Result<CommandOutput, AppError>> {
  switch (args.command) {
    case "detect":
      return detectCommand(args.cwd);
    case "plan":
      return planCommand(args);
    case "apply":
      return applyCommand(args);
    case "check":
      return checkCommand(args);
    case "add-rule":
      return addRuleCommand(args);
    case "audit":
      return auditCommand(args);
    case "agents-md":
      return agentsMdCommand(args.cwd);
    case "self-check":
      return selfCheckCommand(args);
    case "help":
      return err(appError("usage", "help is handled by the CLI entry point", { fix: "Run `guardrails --help`." }));
  }
}

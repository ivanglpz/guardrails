import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { andThen, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { analyze } from "../analysis.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { buildProfile } from "../profile.js";
import { reportAudit } from "./audit.js";
import { reportCheck } from "./check.js";

export async function selfCheckCommand(args: ParsedArgs): Promise<Result<CommandOutput, AppError>> {
  const profile = buildProfile(args.cwd);
  if (!profile.ok) return profile;
  const analysis = await analyze(args.cwd, profile.value, []);
  return andThen(reportCheck(analysis, args.cwd), (check) =>
    andThen(reportAudit(analysis, args.cwd, flagBool(args, "offline")), (audit) =>
      ok({
        exit: check.exit === EXIT.ok && audit.exit === EXIT.ok ? EXIT.ok : EXIT.findings,
        data: { verdict: check.exit === EXIT.ok && audit.exit === EXIT.ok ? "clean" : "fix", check: check.data, audit: audit.data, phasesMs: analysis.phasesMs },
        text: `${check.text}\n${audit.text}`,
      }),
    ),
  );
}

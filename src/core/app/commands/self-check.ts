import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { andThen, ok } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { analyze, optionsFrom } from "../analysis.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { buildSession } from "../session.js";
import { reportAudit } from "./audit.js";
import { reportCheck } from "./check.js";

export async function selfCheckCommand(args: ParsedArgs, registry: readonly Pack[]): Promise<Result<CommandOutput, AppError>> {
  const session = buildSession(args.cwd, registry);
  if (!session.ok) return session;
  const analyzed = await analyze(args.cwd, session.value.profile, session.value.packs, [], optionsFrom(args));
  if (!analyzed.ok) return analyzed;
  const analysis = analyzed.value;
  return andThen(reportCheck(analysis), (check) =>
    andThen(reportAudit(analysis, flagBool(args, "offline")), (audit) => {
      const clean = check.exit === EXIT.ok && audit.exit === EXIT.ok;
      return ok({ exit: clean ? EXIT.ok : EXIT.findings, data: { cached: analysis.cached, verdict: clean ? (check.data["verdict"] === "debt" ? "debt" : "clean") : "fix", check: check.data, audit: audit.data, phasesMs: analysis.phasesMs }, text: `${check.text}\n${audit.text}` });
    }),
  );
}

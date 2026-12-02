import { appError } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack, RuleRequest } from "../../domain/pack.js";
import { andThen, err } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { flagBool, flagString } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { buildSession } from "../session.js";

function requestFrom(args: ParsedArgs, name: string): RuleRequest {
  return {
    name,
    message: flagString(args, "message") ?? "",
    selector: flagString(args, "selector") ?? "",
    bad: flagString(args, "bad") ?? "",
    good: flagString(args, "good") ?? "",
    files: (flagString(args, "files") ?? "").split(",").filter((item) => item !== ""),
    promote: flagBool(args, "promote"),
    from: flagString(args, "from"),
  };
}

const NAME_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export function addRuleCommand(args: ParsedArgs, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  return andThen(buildSession(args.cwd, registry), ({ profile, packs }) => {
    const owner = flagString(args, "pack");
    const author = packs.filter((pack) => pack.addRule !== undefined && (owner === undefined || pack.id === owner)).at(-1);
    if (author?.addRule === undefined) {
      return err(appError("not-applicable", "no active pack can author rules", { fix: `Active packs: ${packs.map((pack) => pack.id).join(", ")}. Pass --pack <id> for a pack that supports add-rule.` }));
    }
    const [name] = args.positionals;
    if (name === undefined || !NAME_PATTERN.test(name)) {
      return err(appError("invalid-name", `rule name "${name ?? ""}" must be kebab-case`, { fix: "Pass a kebab-case name, e.g. `guardrails add-rule no-fetch-in-components --message ...`." }));
    }
    const request = requestFrom(args, name);
    return author.addRule({ root: args.cwd, profile, packs }, request);
  });
}

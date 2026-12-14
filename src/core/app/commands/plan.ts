import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { stringifyJson } from "../../domain/json.js";
import type { Ctx } from "../../domain/constraint.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput, Requirement } from "../../domain/types.js";
import type { Pack } from "../../domain/pack.js";
import { writeManaged } from "../../infra/fs.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { catalogOf } from "../catalog.js";
import type { Entry } from "../catalog.js";
import { commandsOf } from "../ci-plan.js";
import { PROFILE_PATH, buildSession } from "../session.js";

type Status = "installed" | "gap" | "not-applicable" | "declined";

interface PlanItem {
  readonly id: string;
  readonly pack: string;
  readonly title: string;
  readonly layer: string;
  readonly why: string;
  readonly status: Status;
  readonly reason?: string;
  readonly requires: readonly Requirement[];
  readonly apply: string;
}

function itemOf({ constraint, pack }: Entry, ctx: Ctx): PlanItem {
  const { profile } = ctx;
  const base = { id: constraint.id, pack, title: constraint.title, layer: constraint.layer, why: constraint.why, apply: `guardrails apply ${constraint.id}` };
  const reason = constraint.notApplicable(profile);
  if (reason !== null) return { ...base, status: "not-applicable", reason, requires: [] };
  const done = constraint.isInstalled(ctx);
  const declined = profile.config.declined[constraint.id];
  if (!done && declined !== undefined) return { ...base, status: "declined", reason: declined, requires: [] };
  return { ...base, status: done ? "installed" : "gap", requires: done ? [] : constraint.requires(profile, ctx.packs) };
}

const MARK: Readonly<Record<Status, string>> = { gap: "GAP ", installed: "ok  ", "not-applicable": "n/a ", declined: "skip" };

function render(items: readonly PlanItem[], install: string | null): string {
  const gaps = items.filter((item) => item.status === "gap").length;
  const count = (status: Status): number => items.filter((item) => item.status === status).length;
  return [
    ...items.map((item) => `${MARK[item.status]} ${item.id} [${item.pack}]${item.reason === undefined ? "" : ` (${item.reason})`}`),
    `${count("installed")} installed, ${gaps} gaps, ${count("not-applicable")} not applicable, ${count("declined")} declined`,
    ...(install === null ? [] : [`first install the packages: ${install}`]),
    ...(gaps > 0 ? ["then: guardrails apply <id> for each GAP, in the order above"] : []),
  ].join("\n");
}

export function planCommand(args: ParsedArgs, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  return map(buildSession(args.cwd, registry), ({ profile, packs }) => {
    writeManaged(args.cwd, PROFILE_PATH, stringifyJson(profile));
    const ctx: Ctx = { root: args.cwd, profile, packs };
    const items = catalogOf(packs).map((entry) => itemOf(entry, ctx));
    const gaps = items.filter((item) => item.status === "gap");
    const packages = [...new Set(gaps.flatMap((item) => item.requires.map((requirement) => requirement.pkg)))];
    const install = packages.length === 0 ? null : (commandsOf(packs)?.installDev(profile, packages) ?? `install: ${packages.join(" ")}`);
    const counts = { installed: items.filter((item) => item.status === "installed").length, gaps: gaps.length, notApplicable: items.filter((item) => item.status === "not-applicable").length, declined: items.filter((item) => item.status === "declined").length };
    return { exit: flagBool(args, "fail-on-gaps") && gaps.length > 0 ? EXIT.findings : EXIT.ok, data: { packs: profile.packs.map((pack) => pack.id), counts, install, items }, text: render(items, install) };
  });
}

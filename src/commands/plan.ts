import type { ParsedArgs } from "../args.js";
import { flagBool } from "../args.js";
import { CATALOG } from "../catalog/index.js";
import type { CommandResult, Requirement } from "../types.js";
import { EXIT } from "../types.js";
import { writeManaged } from "../lib/fs.js";
import { stringifyJson } from "../lib/json.js";
import { PROFILE_PATH, buildProfile } from "../profile/detect.js";
import { installDevCommand } from "../profile/pure.js";

type Status = "installed" | "gap" | "not-applicable";

interface PlanItem {
  id: string;
  title: string;
  layer: string;
  why: string;
  status: Status;
  reason?: string;
  requires: Requirement[];
  apply: string;
}

export function planCommand(args: ParsedArgs): CommandResult {
  const root = args.cwd;
  const profile = buildProfile(root);
  writeManaged(root, PROFILE_PATH, stringifyJson(profile));
  const items = CATALOG.map((constraint): PlanItem => {
    const reason = constraint.notApplicable(profile);
    const base = { id: constraint.id, title: constraint.title, layer: constraint.layer, why: constraint.why, apply: `guardrails apply ${constraint.id}` };
    if (reason !== null) return { ...base, status: "not-applicable", reason, requires: [] };
    const installed = constraint.isInstalled({ root, profile });
    return { ...base, status: installed ? "installed" : "gap", requires: installed ? [] : constraint.requires(profile) };
  });
  const gaps = items.filter((item) => item.status === "gap");
  const packages = [...new Set(gaps.flatMap((item) => item.requires.map((requirement) => requirement.pkg)))];
  const counts = {
    installed: items.filter((item) => item.status === "installed").length,
    gaps: gaps.length,
    notApplicable: items.filter((item) => item.status === "not-applicable").length,
  };
  const install = packages.length === 0 ? null : installDevCommand(profile.packageManager, packages);
  const lines = items.map((item) => `${item.status === "gap" ? "GAP " : item.status === "installed" ? "ok  " : "n/a "} ${item.id}${item.reason ? ` (${item.reason})` : ""}`);
  const text = [
    ...lines,
    `${counts.installed} installed, ${counts.gaps} gaps, ${counts.notApplicable} not applicable`,
    ...(install === null ? [] : [`first install the packages: ${install}`]),
    ...(counts.gaps > 0 ? ["then: guardrails apply <id> for each GAP, in the order above"] : []),
  ].join("\n");
  const failing = flagBool(args, "fail-on-gaps") && counts.gaps > 0;
  return { exit: failing ? EXIT.findings : EXIT.ok, data: { counts, install, items }, text };
}

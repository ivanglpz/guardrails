import { isRecord, parseStrictJson } from "./json.js";
import { run } from "./exec.js";

export type ProtectionStatus = "active" | "missing" | "unknown";

export interface Protection {
  status: ProtectionStatus;
  source: "ruleset" | "branch-protection" | null;
  missing: string[];
  reason: string | null;
}

const REQUIRED_RULES = ["pull_request", "required_status_checks", "non_fast_forward", "deletion"];

function ruleTypes(ruleset: Record<string, unknown>): string[] {
  const rules = ruleset["rules"];
  if (!Array.isArray(rules)) return [];
  return (rules as unknown[]).flatMap((rule) => (isRecord(rule) && typeof rule["type"] === "string" ? [rule["type"]] : []));
}

function targetsBranch(ruleset: Record<string, unknown>, base: string): boolean {
  const conditions = ruleset["conditions"];
  const refName = isRecord(conditions) ? conditions["ref_name"] : null;
  const include = isRecord(refName) && Array.isArray(refName["include"]) ? (refName["include"] as unknown[]) : [];
  return include.some((ref) => ref === `refs/heads/${base}` || ref === "~DEFAULT_BRANCH" || ref === "~ALL");
}

export function evaluateRuleset(ruleset: Record<string, unknown>, base: string): Protection {
  if (ruleset["enforcement"] !== "active" || !targetsBranch(ruleset, base)) {
    return { status: "missing", source: "ruleset", missing: ["active ruleset targeting the base branch"], reason: null };
  }
  const types = ruleTypes(ruleset);
  const missing = REQUIRED_RULES.filter((type) => !types.includes(type));
  const bypass = ruleset["bypass_actors"];
  if (Array.isArray(bypass) && bypass.length > 0) missing.push("no bypass actors");
  return { status: missing.length === 0 ? "active" : "missing", source: "ruleset", missing, reason: null };
}

export function evaluateClassic(protection: Record<string, unknown>): Protection {
  const missing: string[] = [];
  if (!isRecord(protection["required_pull_request_reviews"])) missing.push("pull request required");
  const checks = protection["required_status_checks"];
  if (!isRecord(checks) || !Array.isArray(checks["contexts"]) || (checks["contexts"] as unknown[]).length === 0) missing.push("required status checks");
  if (isRecord(protection["allow_force_pushes"]) && protection["allow_force_pushes"]["enabled"] === true) missing.push("no force-push");
  const enforce = protection["enforce_admins"];
  if (!isRecord(enforce) || enforce["enabled"] !== true) missing.push("no admin bypass");
  return { status: missing.length === 0 ? "active" : "missing", source: "branch-protection", missing, reason: null };
}

function ghJson(root: string, path: string): unknown {
  const result = run("gh", ["api", path], root);
  return result.status === 0 ? parseStrictJson(result.stdout) : null;
}

export function checkProtection(root: string, remote: { owner: string; repo: string } | null, base: string): Protection {
  if (remote === null) return { status: "unknown", source: null, missing: [], reason: "no GitHub remote named origin" };
  const slug = `repos/${remote.owner}/${remote.repo}`;
  const version = run("gh", ["--version"], root);
  if (version.status !== 0) return { status: "unknown", source: null, missing: [], reason: "gh CLI not available" };
  const list = ghJson(root, `${slug}/rulesets`);
  if (Array.isArray(list)) {
    const evaluated = (list as unknown[]).flatMap((item) => {
      const id = isRecord(item) ? item["id"] : null;
      if (typeof id !== "number") return [];
      const detail = ghJson(root, `${slug}/rulesets/${id}`);
      return isRecord(detail) ? [evaluateRuleset(detail, base)] : [];
    });
    const active = evaluated.find((item) => item.status === "active");
    if (active !== undefined) return active;
  }
  const classic = ghJson(root, `${slug}/branches/${base}/protection`);
  if (isRecord(classic)) return evaluateClassic(classic);
  return {
    status: Array.isArray(list) ? "missing" : "unknown",
    source: null,
    missing: Array.isArray(list) ? ["no active ruleset or branch protection on the base branch"] : [],
    reason: Array.isArray(list) ? null : "gh api failed (not authenticated or no access)",
  };
}

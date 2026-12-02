import { isRecord } from "./json.js";
import type { JsonObject } from "./types.js";

export type ProtectionStatus = "active" | "missing" | "unknown";

export interface Protection {
  readonly status: ProtectionStatus;
  readonly source: "ruleset" | "branch-protection" | null;
  readonly missing: readonly string[];
  readonly reason: string | null;
}

const REQUIRED_RULES: readonly string[] = ["pull_request", "required_status_checks", "non_fast_forward", "deletion"];

export const protectionUnknown = (reason: string): Protection => ({ status: "unknown", source: null, missing: [], reason });

function fromMissing(source: "ruleset" | "branch-protection", missing: readonly string[]): Protection {
  return { status: missing.length === 0 ? "active" : "missing", source, missing, reason: null };
}

function ruleTypes(ruleset: JsonObject): readonly string[] {
  const rules = ruleset["rules"];
  if (!Array.isArray(rules)) return [];
  return (rules as readonly unknown[]).flatMap((rule) => (isRecord(rule) && typeof rule["type"] === "string" ? [rule["type"]] : []));
}

function targetsBranch(ruleset: JsonObject, base: string): boolean {
  const conditions = ruleset["conditions"];
  const refName = isRecord(conditions) ? conditions["ref_name"] : null;
  const include = isRecord(refName) && Array.isArray(refName["include"]) ? (refName["include"] as readonly unknown[]) : [];
  return include.some((ref) => ref === `refs/heads/${base}` || ref === "~DEFAULT_BRANCH" || ref === "~ALL");
}

export function evaluateRuleset(ruleset: JsonObject, base: string): Protection {
  if (ruleset["enforcement"] !== "active" || !targetsBranch(ruleset, base)) {
    return { status: "missing", source: "ruleset", missing: ["active ruleset targeting the base branch"], reason: null };
  }
  const types = ruleTypes(ruleset);
  const bypass = ruleset["bypass_actors"];
  const bypassing = Array.isArray(bypass) && bypass.length > 0 ? ["no bypass actors"] : [];
  return fromMissing("ruleset", [...REQUIRED_RULES.filter((type) => !types.includes(type)), ...bypassing]);
}

function hasChecks(protection: JsonObject): boolean {
  const checks = protection["required_status_checks"];
  return isRecord(checks) && Array.isArray(checks["contexts"]) && (checks["contexts"] as readonly unknown[]).length > 0;
}

function enabled(value: unknown): boolean {
  return isRecord(value) && value["enabled"] === true;
}

export function evaluateClassic(protection: JsonObject): Protection {
  const missing = [
    ...(isRecord(protection["required_pull_request_reviews"]) ? [] : ["pull request required"]),
    ...(hasChecks(protection) ? [] : ["required status checks"]),
    ...(enabled(protection["allow_force_pushes"]) ? ["no force-push"] : []),
    ...(enabled(protection["enforce_admins"]) ? [] : ["no admin bypass"]),
  ];
  return fromMissing("branch-protection", missing);
}

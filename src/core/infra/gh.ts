import { evaluateClassic, evaluateRuleset, protectionUnknown } from "../domain/protection.js";
import type { Protection } from "../domain/protection.js";
import { isRecord, parseStrictJson } from "../domain/json.js";
import { runSync } from "./exec.js";

function ghJson(root: string, path: string): unknown {
  const result = runSync("gh", ["api", path], root);
  const parsed = result.status === 0 ? parseStrictJson(result.stdout) : null;
  return parsed !== null && parsed.ok ? parsed.value : null;
}

function rulesetProtections(root: string, slug: string, base: string, list: readonly unknown[]): readonly Protection[] {
  return list.flatMap((item) => {
    const id = isRecord(item) ? item["id"] : null;
    const detail = typeof id === "number" ? ghJson(root, `${slug}/rulesets/${id}`) : null;
    return isRecord(detail) ? [evaluateRuleset(detail, base)] : [];
  });
}

export function checkProtection(root: string, remote: { readonly owner: string; readonly repo: string } | null, base: string): Protection {
  if (remote === null) return protectionUnknown("no GitHub remote named origin");
  if (runSync("gh", ["--version"], root).status !== 0) return protectionUnknown("gh CLI not available");
  const slug = `repos/${remote.owner}/${remote.repo}`;
  const list = ghJson(root, `${slug}/rulesets`);
  const active = Array.isArray(list) ? rulesetProtections(root, slug, base, list as readonly unknown[]).find((item) => item.status === "active") : undefined;
  if (active !== undefined) return active;
  const classic = ghJson(root, `${slug}/branches/${base}/protection`);
  if (isRecord(classic)) return evaluateClassic(classic);
  if (Array.isArray(list)) return { status: "missing", source: null, missing: ["no active ruleset or branch protection on the base branch"], reason: null };
  return protectionUnknown("gh api failed (not authenticated or no access)");
}

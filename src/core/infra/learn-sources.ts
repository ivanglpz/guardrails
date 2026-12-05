import { HISTORY_PATH, appendHistory, parseHistory, serializeHistory } from "../domain/learn.js";
import type { HistoryRecord } from "../domain/learn.js";
import { parseStrictJson, isRecord } from "../domain/json.js";
import type { TimedStep } from "../domain/perf-learn.js";
import { runSync } from "./exec.js";
import { readText, writeManaged } from "./fs.js";

const FIX_COMMITS = 200;
const REVIEW_PRS = 30;
const CI_RUNS = 10;
const LOG_CAP = 400;

export function readHistory(root: string): readonly HistoryRecord[] {
  return parseHistory(readText(root, HISTORY_PATH));
}

export function recordHistory(root: string, record: HistoryRecord): void {
  writeManaged(root, HISTORY_PATH, serializeHistory(appendHistory(readHistory(root), record)));
}

export function fixCommitSubjects(root: string): readonly string[] {
  const result = runSync("git", ["log", `-${String(FIX_COMMITS)}`, "--pretty=%s%n%b", "-i", "--grep=^fix", "--grep=^revert"], root);
  return result.status === 0 ? result.stdout.split("\n").filter((line) => line.trim() !== "") : [];
}

function ghJson(root: string, args: readonly string[]): string | null {
  const result = runSync("gh", args, root);
  return result.status === 0 ? result.stdout : null;
}

export function reviewComments(root: string, repo: string): { readonly texts: readonly string[]; readonly available: boolean } {
  const list = ghJson(root, ["pr", "list", "--state", "all", "--limit", String(REVIEW_PRS), "--json", "number"]);
  if (list === null) return { texts: [], available: false };
  const numbers = [...list.matchAll(/"number":\s*(\d+)/g)].map((match) => match[1] ?? "");
  const bodies = numbers.flatMap((number) => {
    const out = ghJson(root, ["api", `repos/${repo}/pulls/${number}/comments`, "--jq", ".[].body"]);
    return out === null ? [] : out.split("\n").filter((line) => line.trim() !== "");
  });
  return { texts: bodies, available: true };
}

export function ciFailureLines(root: string): { readonly texts: readonly string[]; readonly available: boolean } {
  const list = ghJson(root, ["run", "list", "--status", "failure", "--limit", String(CI_RUNS), "--json", "databaseId"]);
  if (list === null) return { texts: [], available: false };
  const ids = [...list.matchAll(/"databaseId":\s*(\d+)/g)].map((match) => match[1] ?? "");
  const lines = ids.flatMap((id) => (ghJson(root, ["run", "view", id, "--log-failed"]) ?? "").split("\n").slice(0, LOG_CAP));
  return { texts: lines, available: true };
}

const TIMING_RUNS = 8;

function stepsOf(job: unknown): readonly TimedStep[] {
  if (!isRecord(job) || typeof job["name"] !== "string" || !Array.isArray(job["steps"])) return [];
  const name = job["name"];
  return (job["steps"] as readonly unknown[]).flatMap((step) => {
    if (!isRecord(step) || typeof step["name"] !== "string" || typeof step["startedAt"] !== "string" || typeof step["completedAt"] !== "string") return [];
    const ms = Date.parse(step["completedAt"]) - Date.parse(step["startedAt"]);
    return Number.isFinite(ms) && ms >= 0 ? [{ job: name, step: step["name"], ms }] : [];
  });
}

function runSteps(root: string, id: string): readonly TimedStep[] {
  const out = ghJson(root, ["run", "view", id, "--json", "jobs"]);
  const parsed = out === null ? null : parseStrictJson(out);
  const jobs = parsed !== null && parsed.ok && isRecord(parsed.value) ? parsed.value["jobs"] : null;
  return Array.isArray(jobs) ? (jobs as readonly unknown[]).flatMap(stepsOf) : [];
}

export function ciStepTimings(root: string): { readonly runs: readonly (readonly TimedStep[])[]; readonly available: boolean } {
  const list = ghJson(root, ["run", "list", "--status", "success", "--event", "pull_request", "--limit", String(TIMING_RUNS), "--json", "databaseId"]);
  if (list === null) return { runs: [], available: false };
  const ids = [...list.matchAll(/"databaseId":\s*(\d+)/g)].map((match) => match[1] ?? "");
  return { runs: ids.map((id) => runSteps(root, id)).filter((steps) => steps.length > 0), available: true };
}

export function openIssue(root: string, title: string, body: string): { readonly url: string | null; readonly updated: boolean } {
  const found = ghJson(root, ["issue", "list", "--state", "open", "--search", `${title} in:title`, "--json", "number,title"]);
  const parsed = found === null ? null : parseStrictJson(found);
  const existing = parsed !== null && parsed.ok && Array.isArray(parsed.value) ? (parsed.value as readonly unknown[]).find((item) => isRecord(item) && item["title"] === title) : undefined;
  const number = isRecord(existing) ? existing["number"] : null;
  if (typeof number === "number") {
    const edited = runSync("gh", ["issue", "edit", String(number), "--body", body], root);
    return { url: edited.status === 0 ? `#${String(number)}` : null, updated: true };
  }
  const created = runSync("gh", ["issue", "create", "--title", title, "--body", body], root);
  return { url: created.status === 0 ? created.stdout.trim() : null, updated: false };
}

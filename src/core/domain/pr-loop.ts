import { isRecord } from "./json.js";
import type { JsonObject } from "./types.js";
import { THRESHOLDS } from "./thresholds.js";

export type CheckState = "pass" | "fail" | "pending" | "skipped";
export type Verdict = "green" | "pending" | "fix" | "escalate";

export interface CheckRun {
  readonly name: string;
  readonly state: CheckState;
  readonly url: string;
  readonly jobId: string | null;
}

export interface PrInfo {
  readonly number: number;
  readonly url: string;
  readonly head: string;
  readonly branch: string;
  readonly base: string;
  readonly checks: readonly CheckRun[];
}

export interface Actionable {
  readonly check: string;
  readonly file: string;
  readonly line: number;
  readonly rule: string | null;
  readonly test: string | null;
  readonly message: string;
  readonly fix: string;
}

export interface FailingCheck {
  readonly check: string;
  readonly url: string;
  readonly diagnostics: readonly Actionable[];
}

export interface Attempts {
  readonly used: number;
  readonly left: number;
  readonly limit: number;
}

export interface LoopState {
  readonly prs: Readonly<Record<string, readonly string[]>>;
}

export const EMPTY_STATE: LoopState = Object.freeze({ prs: Object.freeze({}) });
export const MARKER = "<!-- guardrails-pr-diagnostics -->";

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function runState(status: string, conclusion: string): CheckState {
  if (status !== "COMPLETED") return "pending";
  if (conclusion === "SUCCESS" || conclusion === "NEUTRAL") return "pass";
  return conclusion === "SKIPPED" ? "skipped" : "fail";
}

function contextState(state: string): CheckState {
  if (state === "SUCCESS") return "pass";
  return state === "PENDING" || state === "EXPECTED" ? "pending" : "fail";
}

function checkOf(entry: JsonObject): CheckRun {
  const isRun = entry["__typename"] === "CheckRun";
  const url = text(isRun ? entry["detailsUrl"] : entry["targetUrl"]);
  return {
    name: text(isRun ? entry["name"] : entry["context"]),
    state: isRun ? runState(text(entry["status"]), text(entry["conclusion"])) : contextState(text(entry["state"])),
    url,
    jobId: /\/job\/(\d+)/.exec(url)?.[1] ?? null,
  };
}

export function parsePr(value: unknown): PrInfo | null {
  if (!isRecord(value) || typeof value["number"] !== "number") return null;
  const rollup = Array.isArray(value["statusCheckRollup"]) ? (value["statusCheckRollup"] as readonly unknown[]) : [];
  return {
    number: value["number"],
    url: text(value["url"]),
    head: text(value["headRefOid"]),
    branch: text(value["headRefName"]),
    base: text(value["baseRefName"]),
    checks: rollup.filter(isRecord).map(checkOf),
  };
}

export function verdictOf(checks: readonly CheckRun[], ignore: readonly string[], ignorePending: boolean): Exclude<Verdict, "escalate"> {
  const relevant = checks.filter((check) => !ignore.includes(check.name));
  if (relevant.some((check) => check.state === "fail")) return "fix";
  return !ignorePending && relevant.some((check) => check.state === "pending") ? "pending" : "green";
}

export function parseState(source: string | null): LoopState {
  const parsed: unknown = source === null ? null : safeParse(source);
  const prs = isRecord(parsed) ? parsed["prs"] : null;
  if (!isRecord(prs)) return EMPTY_STATE;
  return { prs: Object.fromEntries(Object.entries(prs).map(([key, shas]) => [key, Array.isArray(shas) ? shas.filter((sha): sha is string => typeof sha === "string") : []])) };
}

function safeParse(source: string): unknown {
  try {
    return JSON.parse(source) as unknown;
  } catch {
    return null;
  }
}

export function failedShas(state: LoopState, pr: number): readonly string[] {
  return state.prs[String(pr)] ?? [];
}

export function recordFailure(state: LoopState, pr: number, sha: string): LoopState {
  const known = failedShas(state, pr);
  return known.includes(sha) ? state : { prs: { ...state.prs, [String(pr)]: [...known, sha] } };
}

export function clearPr(state: LoopState, pr: number): LoopState {
  return { prs: Object.fromEntries(Object.entries(state.prs).filter(([key]) => key !== String(pr))) };
}

export function attemptsOf(shas: readonly string[]): Attempts {
  const used = Math.max(0, shas.length - 1);
  const limit = THRESHOLDS.repairAttempts.value;
  return { used, left: Math.max(0, limit - used), limit };
}

export function nextStep(verdict: Verdict, attempts: Attempts): string {
  if (verdict === "green") return "All checks are green: merge with `gh pr merge --auto --squash`.";
  if (verdict === "pending") return "Checks are still running: run `guardrails pr-status --wait --json` again.";
  if (verdict === "escalate") return `Stop. ${String(attempts.limit)} repair attempts did not turn the PR green. Ask a human for help and hand over failing[] from this output.`;
  return `Fix every entry in failing[].diagnostics (file, line, rule or test, fix), run \`guardrails check --json\` until clean, commit, push to this branch, then run \`guardrails pr-repair --wait --json\` again. ${String(attempts.left)} of ${String(attempts.limit)} attempts left.`;
}

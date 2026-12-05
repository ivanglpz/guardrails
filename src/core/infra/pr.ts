import { relative, resolve } from "node:path";
import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { parseStrictJson, stringifyJson } from "../domain/json.js";
import { EMPTY_STATE, MARKER, parseState, parsePr } from "../domain/pr-loop.js";
import type { LoopState, PrInfo } from "../domain/pr-loop.js";
import { err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import { runAsync, runSync } from "./exec.js";
import { readText, writeManaged } from "./fs.js";

const LOG_LIMIT = 400000;
const POLL_SECONDS = 3;
const FIELDS = "number,url,headRefOid,headRefName,baseRefName,statusCheckRollup";

const ghMissing = (detail: string): AppError =>
  appError("missing-dependency", `gh could not read the pull request: ${detail}`, { fix: "Run from the PR branch with `gh auth status` green, or pass --pr <number>." });

export function readPr(root: string, number: string | undefined): Result<PrInfo, AppError> {
  const result = runSync("gh", ["pr", "view", ...(number === undefined ? [] : [number]), "--json", FIELDS], root);
  if (result.status !== 0) return err(ghMissing(result.stderr.trim() || "no pull request for this branch"));
  const parsed = parseStrictJson(result.stdout);
  const pr = parsed.ok ? parsePr(parsed.value) : null;
  return pr === null ? err(ghMissing("unexpected gh output")) : ok(pr);
}

export async function jobLog(root: string, jobId: string): Promise<string> {
  const result = await runAsync("gh", ["api", "--allow-escape-sequences", `repos/{owner}/{repo}/actions/jobs/${jobId}/logs`], root);
  return result.status === 0 ? result.stdout.slice(-LOG_LIMIT) : `could not download the log of job ${jobId}: ${result.stderr.trim()}`;
}

export async function waitForChecks(root: string, number: number): Promise<void> {
  await runAsync("gh", ["pr", "checks", String(number), "--watch", "--interval", String(POLL_SECONDS)], root);
}

function commentId(root: string, number: number): string | null {
  const query = `.[] | select(.body | contains("${MARKER}")) | .id`;
  const result = runSync("gh", ["api", `repos/{owner}/{repo}/issues/${String(number)}/comments`, "--paginate", "--jq", query], root);
  return result.status === 0 ? (result.stdout.split("\n").find((line) => line.trim() !== "")?.trim() ?? null) : null;
}

export function upsertComment(root: string, number: number, body: string): boolean {
  const id = commentId(root, number);
  const target = id === null ? `repos/{owner}/{repo}/issues/${String(number)}/comments` : `repos/{owner}/{repo}/issues/comments/${id}`;
  return runSync("gh", ["api", "--method", id === null ? "POST" : "PATCH", target, "--input", "-"], root, JSON.stringify({ body })).status === 0;
}

function statePath(root: string): string | null {
  const result = runSync("git", ["rev-parse", "--git-path", "guardrails-pr-loop.json"], root);
  return result.status === 0 ? relative(root, resolve(root, result.stdout.trim())) : null;
}

export function readLoopState(root: string): LoopState {
  const path = statePath(root);
  return path === null ? EMPTY_STATE : parseState(readText(root, path));
}

export function writeLoopState(root: string, state: LoopState): void {
  const path = statePath(root);
  if (path !== null) writeManaged(root, path, stringifyJson(state));
}

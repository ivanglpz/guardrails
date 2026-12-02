import { HISTORY_PATH, appendHistory, parseHistory, serializeHistory } from "../domain/learn.js";
import type { HistoryRecord } from "../domain/learn.js";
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

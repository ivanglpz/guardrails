import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord, parseStrictJson } from "../domain/json.js";
import type { PackAnalysis } from "../domain/pack.js";
import { parseStoredResults } from "../domain/perf.js";
import { runSync } from "./exec.js";
import { sha256 } from "./hash.js";

const EXCLUDED: ReadonlySet<string> = new Set([".guardrails/history.jsonl", ".guardrails/profile.json"]);
const LARGE_FILE_BYTES = 2 * 1024 * 1024;
const EXTRA_FILES = ["coverage/coverage-summary.json", "node_modules/.modules.yaml", "node_modules/.package-lock.json", "node_modules/.yarn-state.yml"] as const;

function fileFingerprint(root: string, rel: string): string {
  const path = join(root, rel);
  if (!existsSync(path)) return `${rel}\0missing`;
  const stat = statSync(path);
  if (!stat.isFile()) return `${rel}\0special`;
  return stat.size > LARGE_FILE_BYTES ? `${rel}\0${String(stat.size)}\0${String(stat.mtimeMs)}` : sha256([`${rel}\0`, readFileSync(path, "latin1")]);
}

function gitLine(root: string, args: readonly string[]): string {
  const result = runSync("git", args, root);
  return result.status === 0 ? result.stdout.trim() : "";
}

export function treeKey(root: string, extra: readonly string[], baseBranch: string): string | null {
  const listed = runSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], root);
  if (listed.status !== 0) return null;
  const files = [...new Set(listed.stdout.split("\0").filter((file) => file !== "" && !EXCLUDED.has(file)))].toSorted();
  const refs = [gitLine(root, ["rev-parse", "HEAD"]), gitLine(root, ["rev-parse", "--verify", "--quiet", `origin/${baseBranch}`]), gitLine(root, ["rev-parse", "--verify", "--quiet", baseBranch])];
  return sha256([...extra, ...refs, ...[...files, ...EXTRA_FILES].map((file) => fileFingerprint(root, file))].map((part) => `${part}\n`));
}

export interface CacheSlot {
  readonly dir: string;
  readonly repoKey: string;
  readonly scopeKey: string;
}

function slotPath(slot: CacheSlot): string {
  return join(slot.dir, "results", slot.repoKey, `${slot.scopeKey}.json`);
}

export function readCached(slot: CacheSlot, key: string): readonly PackAnalysis[] | null {
  const path = slotPath(slot);
  if (!existsSync(path)) return null;
  const parsed = parseStrictJson(readFileSync(path, "utf8"));
  if (!parsed.ok || !isRecord(parsed.value) || parsed.value["key"] !== key) return null;
  return parseStoredResults(parsed.value["results"]);
}

export function writeCached(slot: CacheSlot, key: string, results: readonly PackAnalysis[]): void {
  const path = slotPath(slot);
  mkdirSync(join(slot.dir, "results", slot.repoKey), { recursive: true });
  const temp = `${path}.${String(process.pid)}.tmp`;
  writeFileSync(temp, JSON.stringify({ key, results }));
  renameSync(temp, path);
}

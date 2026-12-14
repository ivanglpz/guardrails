import { isRecord, parseStrictJson } from "./json.js";
import type { PackAnalysis } from "./pack.js";

export interface Shard {
  readonly index: number;
  readonly count: number;
}

export const SHARD_FILE_THRESHOLD = 400;
export const DEFAULT_SHARDS = 3;
export const SOURCE_EXTENSIONS: readonly string[] = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];

export function parseShard(text: string): Shard | null {
  const match = /^(\d+)\/(\d+)$/.exec(text.trim());
  const index = match === null ? -1 : Number(match[1]);
  const count = match === null ? 0 : Number(match[2]);
  return count >= 1 && index < count ? { index, count } : null;
}

export function pickShard(files: readonly string[], shard: Shard): readonly string[] {
  return files.toSorted().filter((_, position) => position % shard.count === shard.index);
}

export function shardsFor(sourceFiles: number): number {
  return sourceFiles >= SHARD_FILE_THRESHOLD ? DEFAULT_SHARDS : 1;
}

export function isSourceFile(file: string): boolean {
  return SOURCE_EXTENSIONS.some((extension) => file.endsWith(extension));
}

export type RuleCounts = Readonly<Record<string, number>>;

export interface ShardFile {
  readonly version: 1;
  readonly shard: Shard;
  readonly packs: Readonly<Record<string, RuleCounts>>;
}

export function shardFile(shard: Shard, results: readonly PackAnalysis[]): ShardFile {
  return { version: 1, shard, packs: Object.fromEntries(results.flatMap((result) => (result.ratchetCounts === undefined ? [] : [[result.pack, result.ratchetCounts] as const]))) };
}

function countsOf(value: unknown): RuleCounts {
  return isRecord(value) ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === "number")) : {};
}

function shardOf(value: unknown): Shard | null {
  const index = isRecord(value) ? value["index"] : undefined;
  const count = isRecord(value) ? value["count"] : undefined;
  return typeof index === "number" && typeof count === "number" && count >= 1 && index < count ? { index, count } : null;
}

export function parseShardFile(text: string): ShardFile | null {
  const parsed = parseStrictJson(text);
  const root = parsed.ok && isRecord(parsed.value) ? parsed.value : null;
  const shard = root === null ? null : shardOf(root["shard"]);
  const packs = root === null ? null : root["packs"];
  if (shard === null || !isRecord(packs)) return null;
  return { version: 1, shard, packs: Object.fromEntries(Object.entries(packs).map(([pack, counts]) => [pack, countsOf(counts)])) };
}

export interface MergedShards {
  readonly count: number;
  readonly missing: readonly number[];
  readonly packs: Readonly<Record<string, RuleCounts>>;
}

export function mergeShards(files: readonly ShardFile[]): MergedShards {
  const count = files.reduce((max, file) => Math.max(max, file.shard.count), 0);
  const unique = files.filter((file, position) => files.findIndex((other) => other.shard.index === file.shard.index) === position);
  const present = new Set(unique.map((file) => file.shard.index));
  const names = [...new Set(unique.flatMap((file) => Object.keys(file.packs)))];
  const sum = (pack: string): RuleCounts =>
    unique.reduce<Readonly<Record<string, number>>>((acc, file) => Object.entries(file.packs[pack] ?? {}).reduce((inner, [rule, n]) => ({ ...inner, [rule]: (inner[rule] ?? 0) + n }), acc), {});
  return { count, missing: Array.from({ length: count }, (_, index) => index).filter((index) => !present.has(index)), packs: Object.fromEntries(names.map((pack) => [pack, sum(pack)])) };
}

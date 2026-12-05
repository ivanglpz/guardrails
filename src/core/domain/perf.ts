import { isAbsolute, posix, relative, sep } from "node:path";
import { isRecord, parseStrictJson } from "./json.js";
import type { PackAnalysis } from "./pack.js";

export const DEFAULT_MAX_JOBS = 1;
export const DEFAULT_LOCK_TIMEOUT_MS = 600_000;
export const DEFAULT_MAX_OLD_SPACE_MB = 2048;

const OLD_SPACE_FLAG = "--max-old-space-size";

export function positiveInt(raw: string | undefined, fallback: number): number {
  const value = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

export const MAX_ESLINT_THREADS = 4;

export function defaultEslintThreads(cpus: number, maxJobs: number): number {
  return Math.max(1, Math.min(MAX_ESLINT_THREADS, Math.floor(cpus / maxJobs) - 1));
}

export function mergeNodeOptions(existing: string | undefined, maxOldSpaceMb: number): string {
  const current = existing?.trim() ?? "";
  return current.includes(OLD_SPACE_FLAG) ? current : `${current} ${OLD_SPACE_FLAG}=${String(maxOldSpaceMb)}`.trim();
}

export interface CacheDirInput {
  readonly override: string | undefined;
  readonly xdg: string | undefined;
  readonly home: string;
  readonly platform: string;
}

export function cacheDirFor(input: CacheDirInput): string {
  if (input.override !== undefined && input.override !== "") return input.override;
  if (input.xdg !== undefined && input.xdg !== "") return posix.join(input.xdg, "guardrails");
  return input.platform === "darwin" ? posix.join(input.home, "Library", "Caches", "guardrails") : posix.join(input.home, ".cache", "guardrails");
}

export function normalizeScope(root: string, paths: readonly string[]): readonly string[] {
  const relatives = paths.map((path) => (isAbsolute(path) ? relative(root, path) : path).split(sep).join("/"));
  const cleaned = relatives.map((path) => posix.normalize(path).replace(/\/+$/, "")).filter((path) => path !== "" && path !== ".");
  return [...new Set(cleaned)].toSorted();
}

export function inScope(file: string, scope: readonly string[]): boolean {
  if (scope.length === 0) return true;
  const normalized = posix.normalize(file.split(sep).join("/"));
  return scope.some((entry) => normalized === entry || normalized.startsWith(`${entry}/`));
}

export function scopeItems<T extends { readonly file: string }>(items: readonly T[], scope: readonly string[]): readonly T[] {
  return scope.length === 0 ? items : items.filter((item) => inScope(item.file, scope));
}

export interface LockInfo {
  readonly pid: number;
  readonly repo: string;
  readonly startedAt: number;
}

export function renderLockInfo(info: LockInfo): string {
  return JSON.stringify(info);
}

export function parseLockInfo(text: string): LockInfo | null {
  const parsed = parseStrictJson(text);
  if (!parsed.ok || !isRecord(parsed.value)) return null;
  const { pid, repo, startedAt } = parsed.value;
  return typeof pid === "number" && Number.isInteger(pid) && typeof repo === "string" && typeof startedAt === "number" ? { pid, repo, startedAt } : null;
}

export function waitingMessage(holder: LockInfo | null, fallbackRepo: string): string {
  return `guardrails: otra corrida en curso en ${holder?.repo ?? fallbackRepo}, esperando`;
}

const isStringArray = (value: unknown): boolean => Array.isArray(value) && value.every((item) => typeof item === "string");

function hasScalarFields(value: Readonly<Record<string, unknown>>): boolean {
  return typeof value["pack"] === "string" && typeof value["ran"] === "boolean" && (value["missingFix"] === null || typeof value["missingFix"] === "string");
}

function hasCollectionFields(value: Readonly<Record<string, unknown>>): boolean {
  const records = ["metrics", "debt", "phasesMs"].every((name) => isRecord(value[name]));
  return records && Array.isArray(value["diagnostics"]) && Array.isArray(value["skipped"]) && isStringArray(value["failing"]) && isStringArray(value["lines"]);
}

function isStoredAnalysis(value: unknown): boolean {
  return isRecord(value) && hasScalarFields(value) && hasCollectionFields(value);
}

export function parseStoredResults(value: unknown): readonly PackAnalysis[] | null {
  return Array.isArray(value) && value.length > 0 && value.every(isStoredAnalysis) ? (value as readonly PackAnalysis[]) : null;
}

export function cacheable(results: readonly PackAnalysis[]): boolean {
  return results.some((result) => result.ran) && results.every((result) => result.ran || result.skipped.length === 0);
}

import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pack, PackAnalysis } from "../domain/pack.js";
import type { Profile } from "../domain/types.js";
import { analyze, optionsFrom } from "./analysis.js";
import type { ParsedArgs } from "./args.js";

const profile = { git: { baseBranch: "main" } } as unknown as Profile;
const base: Omit<PackAnalysis, "lines"> = { pack: "fake", ran: true, diagnostics: [], skipped: [], metrics: {}, failing: [], debt: {}, missingFix: null, phasesMs: {} };
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function fakePack(log: string, runMs: number): Pack {
  const analyzeFake = async (ctx: { readonly root: string }, paths: readonly string[]): Promise<PackAnalysis> => {
    appendFileSync(log, "start\n");
    await sleep(runMs);
    appendFileSync(log, "end\n");
    return { ...base, lines: [`${ctx.root}:${paths.join(",")}`] };
  };
  return { id: "fake", analyze: analyzeFake } as unknown as Pack;
}

function setup(): { readonly root: string; readonly log: string } {
  const home = mkdtempSync(join(tmpdir(), "guardrails-analysis-"));
  vi.stubEnv("GUARDRAILS_CACHE_DIR", join(home, "cache"));
  const root = join(home, "repo");
  execFileSync("mkdir", [root]);
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeFileSync(join(root, "a.ts"), "export const a = 1;\n");
  const log = join(home, "runs.log");
  writeFileSync(log, "");
  return { root, log };
}

const runs = (log: string): readonly string[] => readFileSync(log, "utf8").split("\n").filter((line) => line !== "");
const options = { noCache: false, lockTimeoutMs: 5000 };

describe("analysis cache and lock", () => {
  beforeEach(() => {
    vi.stubEnv("GUARDRAILS_MAX_JOBS", "1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("answers from the cache when nothing changed, without running the tools", async () => {
    const { root, log } = setup();
    const packs = [fakePack(log, 1)];
    const first = await analyze(root, profile, packs, [], options);
    const second = await analyze(root, profile, packs, [], options);
    expect(first.ok && first.value.cached).toBe(false);
    expect(second.ok && second.value.cached).toBe(true);
    expect(runs(log)).toEqual(["start", "end"]);
    expect(second.ok && second.value.results).toEqual(first.ok && first.value.results);
  });

  it("runs again when a file changed or --no-cache is set", async () => {
    const { root, log } = setup();
    const packs = [fakePack(log, 1)];
    await analyze(root, profile, packs, [], options);
    writeFileSync(join(root, "a.ts"), "export const a = 2;\n");
    const changed = await analyze(root, profile, packs, [], options);
    const forced = await analyze(root, profile, packs, [], { ...options, noCache: true });
    expect(changed.ok && changed.value.cached).toBe(false);
    expect(forced.ok && forced.value.cached).toBe(false);
    expect(runs(log).length).toBe(6);
  });

  it("keeps a separate cache entry per set of paths and passes them to the packs", async () => {
    const { root, log } = setup();
    const packs = [fakePack(log, 1)];
    const scoped = await analyze(root, profile, packs, ["./a.ts"], options);
    const full = await analyze(root, profile, packs, [], options);
    expect(scoped.ok && scoped.value.results[0]?.lines).toEqual([`${root}:a.ts`]);
    expect(scoped.ok && scoped.value.full).toBe(false);
    expect(full.ok && full.value.cached).toBe(false);
    expect(runs(log).length).toBe(4);
  });

});

describe("analysis concurrency", () => {
  beforeEach(() => {
    vi.stubEnv("GUARDRAILS_MAX_JOBS", "1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("never runs two heavy runs at once: the second waits and then reuses the result", async () => {
    const { root, log } = setup();
    const packs = [fakePack(log, 300)];
    const [a, b] = await Promise.all([analyze(root, profile, packs, [], options), analyze(root, profile, packs, [], options)]);
    expect(a.ok && b.ok).toBe(true);
    expect(runs(log)).toEqual(["start", "end"]);
    expect([a.ok && a.value.cached, b.ok && b.value.cached].toSorted()).toEqual([false, true]);
  });

  it("serializes runs that cannot share a result", async () => {
    const { root, log } = setup();
    const packs = [fakePack(log, 200)];
    const forced = { ...options, noCache: true };
    await Promise.all([analyze(root, profile, packs, [], forced), analyze(root, profile, packs, [], forced)]);
    expect(runs(log)).toEqual(["start", "end", "start", "end"]);
  });

  it("fails with busy when the wait exceeds the timeout", async () => {
    const { root, log } = setup();
    const packs = [fakePack(log, 600)];
    const forced = { noCache: true, lockTimeoutMs: 100 };
    const [a, b] = await Promise.all([analyze(root, profile, packs, [], { ...forced, lockTimeoutMs: 5000 }), analyze(root, profile, packs, [], forced)]);
    expect(a.ok).toBe(true);
    expect(!b.ok && b.error.code).toBe("busy");
  });
});

describe("options from the command line", () => {
  const args = (flags: ParsedArgs["flags"]): ParsedArgs => ({ command: "check", positionals: [], flags, json: false, cwd: "/repo" });

  it("reads --no-cache and --lock-timeout", () => {
    expect(optionsFrom(args({}))).toEqual({ noCache: false, lockTimeoutMs: null });
    expect(optionsFrom(args({ "no-cache": true, "lock-timeout": "30" }))).toEqual({ noCache: true, lockTimeoutMs: 30_000 });
    expect(optionsFrom(args({ "lock-timeout": "abc" })).lockTimeoutMs).toBeNull();
  });
});

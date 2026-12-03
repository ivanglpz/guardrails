import { afterEach, describe, expect, it, vi } from "vitest";
import { childEnv, readRuntime } from "./runtime.js";

describe("runtime config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to one heavy job per machine and a bounded heap", () => {
    vi.stubEnv("GUARDRAILS_MAX_JOBS", "");
    vi.stubEnv("GUARDRAILS_LOCK_TIMEOUT_MS", "");
    vi.stubEnv("GUARDRAILS_MAX_OLD_SPACE_MB", "");
    const config = readRuntime();
    expect(config.maxJobs).toBe(1);
    expect(config.lockTimeoutMs).toBe(600_000);
    expect(config.maxOldSpaceMb).toBe(2048);
  });

  it("reads the overrides", () => {
    vi.stubEnv("GUARDRAILS_MAX_JOBS", "3");
    vi.stubEnv("GUARDRAILS_CACHE_DIR", "/tmp/gr-cache");
    expect(readRuntime().maxJobs).toBe(3);
    expect(readRuntime().cacheDir).toBe("/tmp/gr-cache");
  });

  it("caps the memory of child processes", () => {
    vi.stubEnv("NODE_OPTIONS", "");
    vi.stubEnv("GUARDRAILS_MAX_OLD_SPACE_MB", "1536");
    expect(childEnv()["NODE_OPTIONS"]).toBe("--max-old-space-size=1536");
  });
});

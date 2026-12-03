import { describe, expect, it } from "vitest";
import { BLOCK_END, BLOCK_START, mergeAgentsMd, renderAgentsBlock } from "./agents-md.js";
import type { Profile } from "./types.js";

const profile = { git: { baseBranch: "main" }, packs: [{ id: "js-ts", confidence: 1, evidence: [] }] } as unknown as Profile;
const exec = (args: string): string => `pnpm exec guardrails ${args}`;

describe("agents.md block", () => {
  it("documents the PR loop with the repair budget", () => {
    const block = renderAgentsBlock(profile, [], exec);
    expect(block.startsWith(BLOCK_START)).toBe(true);
    expect(block).toContain("pnpm exec guardrails pr-repair --wait --json");
    expect(block).toContain("`escalate`");
    expect(block).toContain("Never push to `main`");
  });

  it("tells agents how to avoid saturating the machine", () => {
    const block = renderAgentsBlock(profile, [], exec);
    expect(block).toContain("pnpm exec guardrails check <paths...> --json");
    expect(block).toContain("otra corrida en curso en <repo>, esperando");
    expect(block).toContain("Never pass `--incremental false`");
    expect(block).toContain("GUARDRAILS_MAX_JOBS");
  });

  it("replaces only its own block", () => {
    const first = mergeAgentsMd("# Mine\n", `${BLOCK_START}\na\n${BLOCK_END}\n`);
    const second = mergeAgentsMd(first, `${BLOCK_START}\nb\n${BLOCK_END}\n`);
    expect(second).toContain("# Mine");
    expect(second).toContain("\nb\n");
    expect(second).not.toContain("\na\n");
  });
});

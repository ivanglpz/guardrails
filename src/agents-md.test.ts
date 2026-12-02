import { describe, expect, it } from "vitest";
import { BLOCK_END, BLOCK_START, mergeAgentsMd } from "./agents-md.js";

const block = `${BLOCK_START}\nnew\n${BLOCK_END}\n`;

describe("mergeAgentsMd", () => {
  it("creates the file when absent", () => {
    expect(mergeAgentsMd(null, block)).toContain("# AGENTS.md");
  });

  it("appends the block without touching existing content", () => {
    const merged = mergeAgentsMd("# Mine\n\nkeep this\n", block);
    expect(merged).toContain("keep this");
    expect(merged).toContain("new");
  });

  it("replaces only its own block on re-run", () => {
    const first = mergeAgentsMd("# Mine\n", `${BLOCK_START}\nold\n${BLOCK_END}\n`);
    const second = mergeAgentsMd(`${first}\nafter\n`, block);
    expect(second).not.toContain("old");
    expect(second).toContain("new");
    expect(second).toContain("after");
  });
});

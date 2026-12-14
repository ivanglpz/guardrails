import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import type { Profile } from "../../../core/domain/types.js";
import { REACT_SPECS } from "./specs.js";

const profile = (react: Readonly<Record<string, unknown>>): Profile => ({
  version: 2,
  name: "x",
  packs: [],
  stack: { react },
  git: { isRepo: false, hooksPath: null, baseBranch: "main", remote: null },
  ci: { github: false, workflows: [] },
  claude: { dir: false, settings: false },
  agentsMd: false,
  config: DEFAULT_CONFIG,
});

const applies = (id: string, react: Readonly<Record<string, unknown>>): string | null => REACT_SPECS.find((spec) => spec.id === id)?.applies?.(profile(react)) ?? "missing spec";

describe("react specs", () => {
  it("applies no-manual-memoization only with the compiler", () => {
    expect(applies("no-manual-memoization", { compiler: true, tanstackQuery: false })).toBeNull();
    expect(applies("no-manual-memoization", { compiler: false, tanstackQuery: false })).not.toBeNull();
  });

  it("owns the react-hooks rules only when the plugin is there", () => {
    const base = { compiler: false, tanstackQuery: false };
    expect(applies("react-hooks-exhaustive-deps", { ...base, hooksPlugin: true })).toBeNull();
    expect(applies("react-hooks-exhaustive-deps", base)).not.toBeNull();
    expect(applies("react-hooks-set-state-in-effect", { ...base, hooksPlugin: true, hooksSetState: false })).not.toBeNull();
    expect(applies("react-hooks-set-state-in-effect", { ...base, hooksPlugin: true, hooksSetState: true })).toBeNull();
  });
});

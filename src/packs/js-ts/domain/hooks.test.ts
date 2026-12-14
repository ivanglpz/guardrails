import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import type { Profile } from "../../../core/domain/types.js";
import { EMPTY_JS_TS } from "./data.js";
import { JS_TS_HOOKS } from "./hooks.js";

const profileWith = (roots: readonly string[]): Profile => ({
  version: 2,
  name: "x",
  packs: [],
  stack: { "js-ts": { ...EMPTY_JS_TS, paths: { ...EMPTY_JS_TS.paths, sourceRoots: roots } } },
  git: { isRepo: true, hooksPath: null, baseBranch: "main", remote: null },
  ci: { github: false, workflows: [] },
  claude: { dir: false, settings: false },
  agentsMd: false,
  config: DEFAULT_CONFIG,
});

describe("pre-commit hook", () => {
  it("lints staged files under every detected code root", () => {
    expect(JS_TS_HOOKS.preCommit(profileWith(["components", "src"]))).toContain("grep -E '^(components|src|app|scripts)/");
  });
});

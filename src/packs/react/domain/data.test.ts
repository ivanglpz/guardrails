import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import type { Profile } from "../../../core/domain/types.js";
import { reactOf } from "./data.js";

const profile = (stack: Profile["stack"]): Profile => ({
  version: 2,
  name: "x",
  packs: [],
  stack,
  git: { isRepo: false, hooksPath: null, baseBranch: "main", remote: null },
  ci: { github: false, workflows: [] },
  claude: { dir: false, settings: false },
  agentsMd: false,
  config: DEFAULT_CONFIG,
});

describe("reactOf", () => {
  it("returns the pack data or an empty one", () => {
    expect(reactOf(profile({}))).toEqual({ version: null, compiler: false, tanstackQuery: false });
    expect(reactOf(profile({ react: { version: "19.2.0", compiler: true, tanstackQuery: false, hooksPlugin: true } })).hooksPlugin).toBe(true);
  });
});

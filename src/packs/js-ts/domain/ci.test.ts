import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import { JS_TS_COMMANDS } from "./ci.js";
import { EMPTY_JS_TS } from "./data.js";
import type { Profile } from "../../../core/domain/types.js";

function profileWith(installed: boolean): Profile {
  return {
    version: 2,
    name: "demo",
    packs: [{ id: "js-ts", confidence: 1, evidence: [] }],
    stack: { "js-ts": { ...EMPTY_JS_TS, guardrails: { installed } } },
    git: { isRepo: true, hooksPath: null, baseBranch: "main", remote: null },
    config: DEFAULT_CONFIG,
    ci: { github: false, workflows: [] },
    claude: { dir: false, settings: false },
    agentsMd: false,
  };
}

describe("cliRequirement", () => {
  it("asks for the scoped package when the CLI is missing", () => {
    expect(JS_TS_COMMANDS.cliRequirement(profileWith(false)).map((requirement) => requirement.pkg)).toEqual(["@whil/guardrails"]);
  });

  it("asks for nothing once the CLI is installed", () => {
    expect(JS_TS_COMMANDS.cliRequirement(profileWith(true))).toEqual([]);
  });
});

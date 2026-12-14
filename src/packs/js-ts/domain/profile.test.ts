import { DEFAULT_CONFIG } from "../../../core/domain/config.js";
import { describe, expect, it } from "vitest";
import { deriveJsTs } from "./profile.js";
import type { Facts } from "../../../core/domain/facts.js";

function factsWith(devDependencies: Readonly<Record<string, string>>, present: readonly string[]): Facts {
  return {
    rootName: "demo",
    topLevel: ["package.json"],
    present,
    json: { "package.json": { name: "demo", devDependencies } },
    text: {},
    tree: [],
    workflows: [],
    git: { isRepo: true, hooksPath: null, baseBranch: "main", originUrl: null },
    config: DEFAULT_CONFIG,
    codeDirs: [],
  };
}

describe("deriveJsTs guardrails detection", () => {
  it("detects the scoped package in devDependencies", () => {
    expect(deriveJsTs(factsWith({ "@whil/guardrails": "0.1.0" }, [])).guardrails.installed).toBe(true);
  });

  it("detects the binary in node_modules", () => {
    expect(deriveJsTs(factsWith({}, ["node_modules/.bin/guardrails"])).guardrails.installed).toBe(true);
  });

  it("is false when neither is present", () => {
    expect(deriveJsTs(factsWith({}, [])).guardrails.installed).toBe(false);
  });
});

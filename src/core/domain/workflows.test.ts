import { describe, expect, it } from "vitest";
import { ensureCiStep } from "./workflows.js";

const step = "      - run: pnpm run test";
const text = ["    steps:", "      - run: pnpm run lint", "      - run: pnpm exec guardrails check --json", ""].join("\n");

describe("ensureCiStep", () => {
  it("inserts the step before the anchor once", () => {
    const next = ensureCiStep(text, step, "guardrails check --json");
    expect(next.split("\n")).toEqual(["    steps:", "      - run: pnpm run lint", step, "      - run: pnpm exec guardrails check --json", ""]);
    expect(ensureCiStep(next, step, "guardrails check --json")).toBe(next);
  });

  it("appends when the anchor is missing", () => {
    expect(ensureCiStep("jobs:\n", step, "nope")).toBe(`jobs:\n${step}\n`);
  });
});

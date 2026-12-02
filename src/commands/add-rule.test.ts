import { describe, expect, it } from "vitest";
import { renderRule, renderRuleTest } from "./add-rule.js";

const spec = { name: "no-fetch", message: 'Use the "service" layer', selector: "CallExpression[callee.name='fetch']", bad: "fetch(u);", good: "getUser(1);" };

describe("renderRule", () => {
  it("embeds message and selector as JSON strings", () => {
    const source = renderRule(spec);
    expect(source).toContain(JSON.stringify(spec.selector));
    expect(source).toContain(JSON.stringify(spec.message));
    expect(source).not.toContain("IMPLEMENTED = false");
  });

  it("marks a rule without selector as a skeleton", () => {
    expect(renderRule({ ...spec, selector: null })).toContain("IMPLEMENTED = false");
  });
});

describe("renderRuleTest", () => {
  it("has a valid and an invalid case", () => {
    const source = renderRuleTest(spec);
    expect(source).toContain('messageId: "violation"');
    expect(source).toContain(JSON.stringify(spec.good));
  });
});

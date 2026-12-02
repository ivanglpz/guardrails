export const UNIMPLEMENTED_MARKER = "IMPLEMENTED = false";

export interface RuleSpec {
  readonly name: string;
  readonly message: string;
  readonly selector: string | null;
  readonly bad: string | null;
  readonly good: string | null;
}

export function renderRule(spec: RuleSpec): string {
  const message = JSON.stringify(spec.message);
  if (spec.selector === null) {
    return [
      "const IMPLEMENTED = false;",
      "",
      "export const rule = {",
      '  meta: { type: "problem", schema: [], messages: { violation: ' + message + " } },",
      "  create() {",
      "    return IMPLEMENTED ? {} : {};",
      "  },",
      "};",
      "",
    ].join("\n");
  }
  return [
    "export const rule = {",
    '  meta: { type: "problem", schema: [], messages: { violation: ' + message + " } },",
    "  create(context) {",
    "    return {",
    `      ${JSON.stringify(spec.selector)}: (node) => context.report({ node, messageId: "violation" }),`,
    "    };",
    "  },",
    "};",
    "",
  ].join("\n");
}

export function renderRuleTest(spec: RuleSpec): string {
  const valid = JSON.stringify(spec.good ?? "export const ok = 1;\n");
  const invalid = spec.bad === null ? "" : `\n    { code: ${JSON.stringify(spec.bad)}, errors: [{ messageId: "violation" }] },\n  `;
  return [
    'import { rule } from "./' + spec.name + '.mjs";',
    'import { makeTester } from "./_rule-tester.mjs";',
    "",
    "const tester = await makeTester();",
    "",
    `tester.run(${JSON.stringify(spec.name)}, rule, {`,
    `  valid: [{ code: ${valid} }],`,
    `  invalid: [${invalid}],`,
    "});",
    "",
  ].join("\n");
}

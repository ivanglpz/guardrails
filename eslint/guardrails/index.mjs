import * as rule0 from "./rules/import-boundaries.mjs";
import * as rule1 from "./rules/no-comments.mjs";
import * as rule2 from "./rules/no-default-export.mjs";
import * as rule3 from "./rules/no-delete.mjs";
import * as rule4 from "./rules/no-enum.mjs";
import * as rule5 from "./rules/no-let.mjs";
import * as rule6 from "./rules/no-member-assignment.mjs";
import * as rule7 from "./rules/no-mutating-array-methods.mjs";
import * as rule8 from "./rules/require-disable-reason.mjs";

export const guardrailsPlugin = {
  meta: { name: "guardrails" },
  rules: {
    "import-boundaries": Object.values(rule0)[0],
    "no-comments": Object.values(rule1)[0],
    "no-default-export": Object.values(rule2)[0],
    "no-delete": Object.values(rule3)[0],
    "no-enum": Object.values(rule4)[0],
    "no-let": Object.values(rule5)[0],
    "no-member-assignment": Object.values(rule6)[0],
    "no-mutating-array-methods": Object.values(rule7)[0],
    "require-disable-reason": Object.values(rule8)[0],
  },
};

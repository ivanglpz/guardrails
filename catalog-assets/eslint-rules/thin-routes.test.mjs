import { thinRoutes } from "./thin-routes.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();
const body = (count) => Array.from({ length: count }, (_, index) => `const a${index} = ${index};`).join("\n");

tester.run("thin-routes", thinRoutes, {
  valid: [{ code: body(3), options: [{ max: 5 }] }, { code: `${body(4)}\n\n\n`, options: [{ max: 4 }] }],
  invalid: [{ code: body(6), options: [{ max: 5 }], errors: [{ messageId: "long" }] }],
});

import { noLet } from "./no-let.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-let", noLet, {
  valid: [
    { code: "const a = 1;" },
  ],
  invalid: [
    { code: "let a = 1;", errors: [{ messageId: "let" }] },
  ],
});

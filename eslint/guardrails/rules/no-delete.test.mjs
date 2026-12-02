import { noDelete } from "./no-delete.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-delete", noDelete, {
  valid: [
    { code: "const a = { b: 1 };" },
  ],
  invalid: [
    { code: "delete a.b;", errors: [{ messageId: "delete" }] },
  ],
});

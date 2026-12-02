import { requireDisableReason } from "./require-disable-reason.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("require-disable-reason", requireDisableReason, {
  valid: [
    { code: "// eslint-disable-next-line no-console -- needed here\nconsole.log(1);" },
  ],
  invalid: [
    { code: "// eslint-disable-next-line no-console\nconsole.log(1);", errors: [{ messageId: "missing" }] },
  ],
});

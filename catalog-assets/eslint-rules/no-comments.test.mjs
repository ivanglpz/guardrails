import { noComments } from "./no-comments.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-comments", noComments, {
  valid: [
    { code: "export const a = 1;" },
    { code: "// eslint-disable-next-line no-console -- needed here\nconsole.log(1);" },
  ],
  invalid: [
    { code: "// hi\nexport const a = 1;", errors: [{ messageId: "forbidden" }] },
  ],
});

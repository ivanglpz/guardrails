import { noDefaultExport } from "./no-default-export.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-default-export", noDefaultExport, {
  valid: [
    { code: "export const a = 1;" },
  ],
  invalid: [
    { code: "export default function A() {}", errors: [{ messageId: "defaultExport" }] },
    { code: "const a = 1;\nexport { a as default };", errors: [{ messageId: "defaultExport" }] },
  ],
});

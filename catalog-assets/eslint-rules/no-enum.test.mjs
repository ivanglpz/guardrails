import { noEnum } from "./no-enum.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-enum", noEnum, {
  valid: [
    { code: "export const A = ['b'] as const;" },
  ],
  invalid: [
    { code: "enum A { B }", errors: [{ messageId: "enum" }] },
  ],
});

import { noMutatingArrayMethods } from "./no-mutating-array-methods.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester({ typed: true });

tester.run("no-mutating-array-methods", noMutatingArrayMethods, {
  valid: [{ code: "const a: readonly number[] = [3, 1];\nexport const b = a.toSorted();", filename: "file.ts" }],
  invalid: [{ code: "export function f(a: number[]) {\n  a.push(1);\n}", filename: "file.ts", errors: [{ messageId: "mutating" }] }],
});

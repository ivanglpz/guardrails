import { queryKeyConstant } from "./query-key-constant.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("query-key-constant", queryKeyConstant, {
  valid: [
    { code: "export const a = { queryKey: [USER_QUERY_KEY, 1] };" },
  ],
  invalid: [
    { code: "export const a = { queryKey: [\"user\"] };", errors: [{ messageId: "literal" }] },
  ],
});

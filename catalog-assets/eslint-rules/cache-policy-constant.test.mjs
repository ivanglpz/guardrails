import { cachePolicyConstant } from "./cache-policy-constant.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("cache-policy-constant", cachePolicyConstant, {
  valid: [
    { code: "export const a = { staleTime: USER_STALE_TIME_MS };" },
  ],
  invalid: [
    { code: "export const a = { staleTime: 1000 };", errors: [{ messageId: "inline" }] },
  ],
});

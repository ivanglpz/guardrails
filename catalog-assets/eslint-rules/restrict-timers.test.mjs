import { restrictTimers } from "./restrict-timers.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("restrict-timers", restrictTimers, {
  valid: [
    { code: "clearTimeout(1);" },
  ],
  invalid: [
    { code: "setTimeout(() => 1, 1);", errors: [{ messageId: "timer" }] },
    { code: "window.setInterval(() => 1, 1);", errors: [{ messageId: "timer" }] },
  ],
});

import { pureComponents } from "./pure-components.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("pure-components", pureComponents, {
  valid: [
    { code: "function A({ id }) { return id; }" },
    { code: "function A() { const onClick = () => Date.now(); return onClick; }" },
    { code: "function helper() { return Math.random(); }" },
    { code: "const useClock = () => { return Date.now(); };" },
  ],
  invalid: [
    { code: "function A() { const id = Math.random(); return id; }", errors: [{ messageId: "impure" }] },
    { code: "const A = () => { const now = new Date(); return now; };", errors: [{ messageId: "impure" }] },
    { code: "function A() { return window.innerWidth; }", errors: [{ messageId: "impure" }] },
  ],
});

import { rulesOfHooks } from "./rules-of-hooks.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("rules-of-hooks", rulesOfHooks, {
  valid: [
    { code: "export function A() { const [a] = useState(0); return a; }" },
    { code: "export const useThing = () => { const a = useRef(null); return a; };" },
    { code: "export const B = memo(() => { useThing(); return null; });" },
    { code: "function helper() { return other(); }" },
  ],
  invalid: [
    { code: "export function A({ on }) { if (on) useThing(); return null; }", errors: [{ messageId: "conditional" }] },
    { code: "export function A({ rows }) { for (const row of rows) useRow(row); return null; }", errors: [{ messageId: "conditional" }] },
    { code: "export function A({ on }) { const v = on && useThing(); return v; }", errors: [{ messageId: "conditional" }] },
    { code: "function helper() { useThing(); }", errors: [{ messageId: "nested" }] },
    { code: "export function A() { const f = () => { useThing(); }; return f; }", errors: [{ messageId: "nested" }] },
  ],
});

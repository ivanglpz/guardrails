import { hookBodyOrder } from "./hook-body-order.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("hook-body-order", hookBodyOrder, {
  valid: [
    { code: "function useThing() {\n  const [a] = useState(1);\n  const f = () => a;\n  return f;\n}" },
  ],
  invalid: [
    { code: "function useThing() {\n  const f = () => 1;\n  const [a] = useState(1);\n  return [f, a];\n}", errors: [{ messageId: "outOfOrder" }] },
  ],
});

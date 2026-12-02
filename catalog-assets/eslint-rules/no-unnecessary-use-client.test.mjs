import { noUnnecessaryUseClient } from "./no-unnecessary-use-client.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-unnecessary-use-client", noUnnecessaryUseClient, {
  valid: [
    { code: "export function A() { return null; }" },
    { code: "'use client';\nexport function A() { const [a] = useState(0); return a; }" },
    { code: "'use client';\nexport const A = () => <button onClick={go} />;" },
    { code: "'use client';\nexport const A = () => window.innerWidth;" },
  ],
  invalid: [{ code: "'use client';\nexport function A() { return null; }", errors: [{ messageId: "unnecessary" }] }],
});

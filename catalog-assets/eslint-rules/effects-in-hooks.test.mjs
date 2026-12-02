import { effectsInHooks } from "./effects-in-hooks.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("effects-in-hooks", effectsInHooks, {
  valid: [
    { code: "import { useState } from \"react\";" },
  ],
  invalid: [
    { code: "import { useEffect } from \"react\";", errors: [{ messageId: "effect" }] },
  ],
});

import { noManualMemoization } from "./no-manual-memoization.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-manual-memoization", noManualMemoization, {
  valid: [
    { code: "import { useState } from \"react\";" },
  ],
  invalid: [
    { code: "import { useMemo } from \"react\";", errors: [{ messageId: "memo" }] },
  ],
});

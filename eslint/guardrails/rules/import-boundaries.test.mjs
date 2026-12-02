import { importBoundaries } from "./import-boundaries.mjs";
import { makeTester } from "./_rule-tester.mjs";

const options = [
  [
    {
      files: "^src/(?!features/[^/]+/)",
      forbid: [{ source: "^src/features/[^/]+/", allowTypeImports: false, message: "Import features only through their index." }],
    },
  ],
];
const tester = await makeTester();

tester.run("import-boundaries", importBoundaries, {
  valid: [{ code: 'import { a } from "@/features/billing";', filename: "src/app.ts", options }],
  invalid: [{ code: 'import { a } from "@/features/billing/components/card";', filename: "src/app.ts", options, errors: [{ messageId: "forbidden" }] }],
});

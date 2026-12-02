import { noProcessExit } from "./no-process-exit.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-process-exit", noProcessExit, {
  valid: [{ code: "process.exitCode = 1;" }, { code: "other.exit(1);" }],
  invalid: [{ code: "process.exit(1);", errors: [{ messageId: "exit" }] }],
});

import { noMemberAssignment } from "./no-member-assignment.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-member-assignment", noMemberAssignment, {
  valid: [
    { code: "const a = { b: 1 };\nref.current = 2;" },
  ],
  invalid: [
    { code: "a.b = 1;", errors: [{ messageId: "assign" }] },
    { code: "a.count++;", errors: [{ messageId: "assign" }] },
  ],
});

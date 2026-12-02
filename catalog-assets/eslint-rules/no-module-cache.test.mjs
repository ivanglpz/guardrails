import { noModuleCache } from "./no-module-cache.mjs";
import { makeTester } from "./_rule-tester.mjs";

const tester = await makeTester();

tester.run("no-module-cache", noModuleCache, {
  valid: [
    { code: "export function create() { return new Map(); }" },
    { code: "const table: ReadonlyMap<string, number> = new Map([['a', 1]]);" },
  ],
  invalid: [
    { code: "const seen = new Set();", errors: [{ messageId: "moduleCache" }] },
    { code: "export const cache = new Map();", errors: [{ messageId: "moduleCache" }] },
  ],
});

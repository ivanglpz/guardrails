import { describe, expect, it } from "vitest";
import { isLogicFile, isTypeOnly, missingTests, testCandidates } from "./pr-tests.js";

describe("isLogicFile", () => {
  it("requires tests for pure logic modules", () => {
    expect(isLogicFile("src/lib/price.ts")).toBe(true);
    expect(isLogicFile("src/hooks/use-cart.ts")).toBe(true);
  });

  it("exempts components, styles, tests, configs, barrels and I/O layers", () => {
    expect(isLogicFile("src/ui/Button.tsx")).toBe(false);
    expect(isLogicFile("src/ui/button.styles.ts")).toBe(false);
    expect(isLogicFile("src/ui/styles.ts")).toBe(false);
    expect(isLogicFile("src/lib/price.test.ts")).toBe(false);
    expect(isLogicFile("vitest.config.ts")).toBe(false);
    expect(isLogicFile("src/lib/index.ts")).toBe(false);
    expect(isLogicFile("src/types/api.d.ts")).toBe(false);
    expect(isLogicFile("src/core/infra/fs.ts")).toBe(false);
    expect(isLogicFile("src/core/app/run.ts")).toBe(false);
    expect(isLogicFile("README.md")).toBe(false);
  });
});

describe("testCandidates and missingTests", () => {
  it("looks for a sibling test or spec", () => {
    expect(testCandidates("src/lib/price.ts")).toContain("src/lib/price.test.ts");
    expect(testCandidates("price.ts")).toContain("price.spec.ts");
  });

  it("reports only logic files without a sibling test", () => {
    const present = (path: string): boolean => path === "src/lib/a.test.ts";
    expect(missingTests(["src/lib/a.ts", "src/lib/b.ts", "src/ui/C.tsx"], present, () => "export const x = 1;")).toEqual(["src/lib/b.ts"]);
  });
});

describe("isTypeOnly", () => {
  it("exempts files that only declare types", () => {
    expect(isTypeOnly('import type { A } from "./a.js";\nexport interface B { readonly a: A }\nexport type C = B;\n')).toBe(true);
    expect(isTypeOnly("export const x = 1;")).toBe(false);
    expect(isTypeOnly("export function f() {}")).toBe(false);
    expect(missingTests(["src/t.ts"], () => false, () => "export type T = string;")).toEqual([]);
  });
});

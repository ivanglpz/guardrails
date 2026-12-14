import type { Pack, TestingSpec } from "../../../core/domain/pack.js";
import { isRecord, parseStrictJson } from "../../../core/domain/json.js";
import { testsLocation } from "../../../core/domain/config.js";
import { jsTs } from "./data.js";

export const VITEST_SPEC: TestingSpec = {
  runner: "vitest",
  packages: ["vitest", "@vitest/coverage-v8"],
  configFile: "vitest.config.ts",
  script: "vitest run --coverage",
  coverageSummary: "coverage/coverage-summary.json",
  config: (profile) => {
    const dir = jsTs(profile).paths.srcDir ?? ".";
    const location = testsLocation(profile.config);
    const include = location.kind === "mirror" ? `["${location.dir}/**/*.test.{ts,tsx}", "${dir}/**/*.test.{ts,tsx}"]` : `["${dir}/**/*.test.{ts,tsx}"]`;
    return [
      'import { defineConfig } from "vitest/config";',
      "",
      "export default defineConfig({",
      "  test: {",
      `    include: ${include},`,
      `    coverage: { provider: "v8", reporter: ["json-summary", "text-summary"], reportsDirectory: "coverage", include: ["${dir}/**/*.{ts,tsx}"] },`,
      "  },",
      "});",
      "",
    ].join("\n");
  },
};

export function pickTesting(packs: readonly Pack[]): TestingSpec | null {
  return packs.flatMap((pack) => (pack.testing === undefined ? [] : [pack.testing])).at(-1) ?? null;
}

export function measuredLines(summary: string | null): number | null {
  const parsed = summary === null ? null : parseStrictJson(summary);
  const total = parsed !== null && parsed.ok && isRecord(parsed.value) ? parsed.value["total"] : null;
  const lines = isRecord(total) ? total["lines"] : null;
  const pct = isRecord(lines) ? lines["pct"] : null;
  return typeof pct === "number" ? pct : null;
}

import type { Diagnostic } from "../../../core/domain/diagnostics.js";
import type { TestsLocation } from "../../../core/domain/config.js";
import { testCandidates } from "./pr-tests.js";

const base = { line: 1, column: 1, severity: "error", tool: "tests" } as const;

export const MISSING_TEST_RULE = "test-next-to-logic";
export const COVERAGE_RULE = "coverage-floor";
export const COVERAGE_LOWERED_RULE = "coverage-floor-lowered";

export function missingTestDiagnostic(file: string, location?: TestsLocation): Diagnostic {
  const [first] = testCandidates(file, location);
  return {
    ...base,
    file,
    rule: MISSING_TEST_RULE,
    message: `${file} changed in this PR and has no test ${location?.kind === "mirror" ? `under ${location.dir}/` : "next to it"}`,
    fix: `Create ${first ?? "<name>.test.ts"}${location?.kind === "mirror" ? "" : ` next to ${file}`} covering its exported functions. Components and styles are exempt; if this file is only wiring, move the logic to a pure module.`,
  };
}

export function coverageDiagnostic(floor: number, measured: number, file: string): Diagnostic {
  return {
    ...base,
    file,
    rule: COVERAGE_RULE,
    message: `line coverage ${String(measured)}% is below the floor ${String(floor)}%`,
    fix: "Add tests for the code you changed until coverage is back at or above the floor. The floor only goes up: never lower it.",
  };
}

export function loweredDiagnostic(before: number, after: number | undefined, file: string): Diagnostic {
  return {
    ...base,
    file,
    rule: COVERAGE_LOWERED_RULE,
    message: `the coverage floor went from ${String(before)}% to ${after === undefined ? "nothing" : `${String(after)}%`} in this PR`,
    fix: `Restore "coverage": ${String(before)} (or higher) in ${file}. Raise coverage with tests instead of lowering the floor.`,
  };
}

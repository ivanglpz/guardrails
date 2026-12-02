import type { TestingSpec } from "../../../core/domain/pack.js";
import { jsTs } from "../../js-ts/domain/data.js";

export const JEST_EXPO_SPEC: TestingSpec = {
  runner: "jest",
  packages: ["jest", "jest-expo", "@types/jest"],
  configFile: "jest.config.cjs",
  script: "jest --coverage",
  coverageSummary: "coverage/coverage-summary.json",
  config: (profile) => {
    const dir = jsTs(profile).paths.srcDir ?? ".";
    return [
      "module.exports = {",
      '  preset: "jest-expo",',
      `  collectCoverageFrom: ["${dir}/**/*.{ts,tsx}", "!${dir}/**/*.test.{ts,tsx}"],`,
      '  coverageReporters: ["json-summary", "text-summary"],',
      '  coverageDirectory: "coverage",',
      "};",
      "",
    ].join("\n");
  },
};

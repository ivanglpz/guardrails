import { describe, expect, it } from "vitest";
import { parseTimingTable } from "./eslint-output.js";
import { defaultEslintThreads } from "../../../core/domain/perf.js";

describe("eslint timing and threads", () => {
  it("parses the TIMING table", () => {
    const table = ["Rule      | Time (ms) | Relative", ":---|---:|---:", "import/no-cycle | 81017.945 | 85.6%", "no-console | 12.1 | 0.0%"].join("\n");
    expect(parseTimingTable(table)).toEqual({ "import/no-cycle": 81018, "no-console": 12 });
  });

  it("leaves a core for the OS and splits the machine across jobs", () => {
    expect(defaultEslintThreads(10, 1)).toBe(4);
    expect(defaultEslintThreads(2, 1)).toBe(1);
    expect(defaultEslintThreads(8, 4)).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { findDisableDirectives } from "./scan.js";

describe("findDisableDirectives", () => {
  it("separates directives with and without a reason", () => {
    const text = [
      "// eslint-disable-next-line no-console",
      "console.log(1);",
      "// eslint-disable-next-line no-console -- needed for the CLI banner",
      "console.log(2);",
      "const a = 1; // not a directive",
    ].join("\n");
    expect(findDisableDirectives(text)).toEqual([
      { line: 1, hasReason: false },
      { line: 3, hasReason: true },
    ]);
  });

  it("handles block comments", () => {
    expect(findDisableDirectives("/* eslint-disable no-console */")).toEqual([{ line: 1, hasReason: false }]);
  });
});

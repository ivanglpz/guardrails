import { describe, expect, it } from "vitest";
import { missingStrictOptions, tscArgs } from "./ts-options.js";

describe("tsc arguments", () => {
  it("runs incrementally and never forces a full run", () => {
    const args = tscArgs("/cache/tsc.tsbuildinfo");
    expect(args).toContain("--incremental");
    expect(args[args.indexOf("--incremental") + 1]).toBe("--tsBuildInfoFile");
    expect(args.slice(args.indexOf("--tsBuildInfoFile"))).toEqual(["--tsBuildInfoFile", "/cache/tsc.tsbuildinfo"]);
  });
});

describe("strict options", () => {
  it("lists what is missing", () => {
    expect(missingStrictOptions({ strict: true })).toContain("exactOptionalPropertyTypes");
    expect(missingStrictOptions({})).toContain("strict");
  });
});

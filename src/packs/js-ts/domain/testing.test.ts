import { describe, expect, it } from "vitest";
import { definePack } from "../../../core/domain/pack-defaults.js";
import { VITEST_SPEC, measuredLines, pickTesting } from "./testing.js";

const pack = (id: string, testing?: typeof VITEST_SPEC): ReturnType<typeof definePack> =>
  definePack({ id, title: id, probe: { paths: [], json: [], text: [], tree: [] }, detect: () => ({ confidence: 1, evidence: [] }), profile: () => ({}), ...(testing === undefined ? {} : { testing }) });

const jest = { ...VITEST_SPEC, runner: "jest" } as const;

describe("testing specs", () => {
  it("picks the most specific pack's runner", () => {
    expect(pickTesting([pack("js-ts", VITEST_SPEC), pack("react-native", jest)])).toBe(jest);
    expect(pickTesting([pack("js-ts", VITEST_SPEC), pack("react")])).toBe(VITEST_SPEC);
    expect(pickTesting([pack("other")])).toBeNull();
  });

  it("reads line coverage from an istanbul json-summary", () => {
    expect(measuredLines('{"total":{"lines":{"pct":81.5}}}')).toBe(81.5);
    expect(measuredLines("not json")).toBeNull();
    expect(measuredLines(null)).toBeNull();
  });
});

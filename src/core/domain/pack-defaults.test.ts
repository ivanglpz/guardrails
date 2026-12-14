import { describe, expect, it } from "vitest";
import { definePack, emptyAnalysis } from "./pack-defaults.js";

describe("definePack", () => {
  it("fills every optional part with an inert default", async () => {
    const pack = definePack({ id: "demo", title: "demo", probe: { paths: [], json: [], text: [], tree: [] }, detect: () => ({ confidence: 0, evidence: [] }), profile: () => ({}) });
    expect(pack.extends).toEqual([]);
    expect("ratchet" in pack).toBe(false);
    expect(await pack.analyze({} as never, [])).toEqual(emptyAnalysis("demo"));
  });
});

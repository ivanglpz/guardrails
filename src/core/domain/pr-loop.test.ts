import { describe, expect, it } from "vitest";
import { attemptsOf, clearPr, failedShas, nextStep, parsePr, parseState, recordFailure, verdictOf } from "./pr-loop.js";

const rollup = [
  { __typename: "CheckRun", name: "check", status: "COMPLETED", conclusion: "FAILURE", detailsUrl: "https://github.com/a/b/actions/runs/1/job/22" },
  { __typename: "CheckRun", name: "status", status: "IN_PROGRESS", conclusion: "", detailsUrl: "" },
  { __typename: "StatusContext", context: "ci/legacy", state: "SUCCESS", targetUrl: "" },
];

const pr = parsePr({ number: 7, url: "u", headRefOid: "abc", headRefName: "feat/x", baseRefName: "main", statusCheckRollup: rollup });

describe("parsePr", () => {
  it("normalizes check runs and status contexts", () => {
    expect(pr?.checks.map((check) => [check.name, check.state, check.jobId])).toEqual([["check", "fail", "22"], ["status", "pending", null], ["ci/legacy", "pass", null]]);
    expect(parsePr({})).toBeNull();
  });
});

describe("verdictOf", () => {
  it("fails on a failing check, waits on pending, ignores named checks", () => {
    const checks = pr?.checks ?? [];
    expect(verdictOf(checks, [], false)).toBe("fix");
    expect(verdictOf(checks, ["check"], false)).toBe("pending");
    expect(verdictOf(checks, ["check"], true)).toBe("green");
  });
});

describe("attempt budget", () => {
  it("escalates after three repair pushes that still fail", () => {
    const state = ["a", "b", "c", "d"].reduce((acc, sha) => recordFailure(acc, 7, sha), parseState(null));
    expect(attemptsOf(failedShas(state, 7))).toEqual({ used: 3, left: 0, limit: 3 });
    expect(attemptsOf(["a"])).toEqual({ used: 0, left: 3, limit: 3 });
    expect(attemptsOf(["a", "b"]).left).toBe(2);
    expect(nextStep("escalate", attemptsOf(["a", "b", "c", "d"]))).toContain("Ask a human");
  });

  it("counts a sha once and forgets a PR once it is green", () => {
    const once = recordFailure(recordFailure(parseState(null), 7, "a"), 7, "a");
    expect(failedShas(once, 7)).toEqual(["a"]);
    expect(failedShas(clearPr(once, 7), 7)).toEqual([]);
    expect(parseState('{"prs":{"7":["a",1]}}').prs["7"]).toEqual(["a"]);
    expect(parseState("not json")).toEqual(parseState(null));
  });
});

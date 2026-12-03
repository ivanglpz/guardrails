import { describe, expect, it } from "vitest";
import { appError, EXIT, exitCodeOf } from "./errors.js";

describe("error codes", () => {
  it("maps a held lock to the precondition exit code", () => {
    expect(exitCodeOf("busy")).toBe(EXIT.precondition);
  });

  it("maps usage errors and verification failures", () => {
    expect(exitCodeOf("usage")).toBe(EXIT.usage);
    expect(exitCodeOf("verify-failed")).toBe(EXIT.verify);
  });

  it("builds an error with its fix", () => {
    expect(appError("busy", "held", { fix: "wait" })).toEqual({ code: "busy", message: "held", fix: "wait" });
  });
});

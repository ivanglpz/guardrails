import { describe, expect, it } from "vitest";
import { parseCli } from "./args.js";

describe("parseCli", () => {
  it("parses command, positionals and --json", () => {
    const parsed = parseCli(["apply", "no-default-export", "--json"], "/repo");
    expect(parsed).toMatchObject({ ok: true, value: { command: "apply", positionals: ["no-default-export"], json: true, cwd: "/repo" } });
  });

  it("returns help with no command", () => {
    expect(parseCli([], "/repo")).toMatchObject({ ok: true, value: { command: "help" } });
  });

  it("rejects unknown commands and flags with a usage error", () => {
    expect(parseCli(["nope"], "/repo")).toMatchObject({ ok: false, error: { code: "usage" } });
    expect(parseCli(["plan", "--wat"], "/repo")).toMatchObject({ ok: false, error: { code: "usage" } });
  });
});

import { describe, expect, it } from "vitest";
import { parseCli } from "./args.js";
import { GuardrailsError } from "./errors.js";

describe("parseCli", () => {
  it("parses command, positionals and --json", () => {
    const parsed = parseCli(["apply", "no-default-export", "--json"], "/repo");
    expect(parsed.command).toBe("apply");
    expect(parsed.positionals).toEqual(["no-default-export"]);
    expect(parsed.json).toBe(true);
    expect(parsed.cwd).toBe("/repo");
  });

  it("returns help with no command", () => {
    expect(parseCli([], "/repo").command).toBe("help");
  });

  it("rejects unknown commands with exit 2", () => {
    try {
      parseCli(["nope"], "/repo");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(GuardrailsError);
      expect((error as GuardrailsError).exit).toBe(2);
    }
  });

  it("rejects unknown flags", () => {
    expect(() => parseCli(["plan", "--wat"], "/repo")).toThrow(GuardrailsError);
  });
});

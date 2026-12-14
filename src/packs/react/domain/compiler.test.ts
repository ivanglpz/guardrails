import { describe, expect, it } from "vitest";
import { detectCompiler } from "./compiler.js";

describe("detectCompiler", () => {
  it("reads experiments.reactCompiler from app.json with or without the expo key", () => {
    expect(detectCompiler(new Set(), {}, { expo: { experiments: { reactCompiler: true } } })).toBe(true);
    expect(detectCompiler(new Set(), {}, { experiments: { reactCompiler: true } })).toBe(true);
    expect(detectCompiler(new Set(), {}, { expo: { experiments: { reactCompiler: false } } })).toBe(false);
  });

  it("reads app.config files, the babel plugin and next.config", () => {
    expect(detectCompiler(new Set(), { "app.config.ts": "experiments: { reactCompiler: true }" }, undefined)).toBe(true);
    expect(detectCompiler(new Set(), { "next.config.ts": "reactCompiler: true" }, undefined)).toBe(true);
    expect(detectCompiler(new Set(["babel-plugin-react-compiler"]), {}, undefined)).toBe(true);
    expect(detectCompiler(new Set(), { "app.config.js": "reactCompiler: false" }, undefined)).toBe(false);
  });
});

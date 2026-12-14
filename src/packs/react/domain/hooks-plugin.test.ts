import { describe, expect, it } from "vitest";
import { hooksPluginOf } from "./hooks-plugin.js";

describe("hooksPluginOf", () => {
  it("owns set-state-in-effect only from react-hooks 6", () => {
    expect(hooksPluginOf(new Set(["eslint-plugin-react-hooks"]), "5.2.0").hooksSetState).toBe(false);
    expect(hooksPluginOf(new Set(["eslint-plugin-react-hooks"]), "7.0.0").hooksSetState).toBe(true);
  });

  it("assumes a recent plugin through eslint-config-expo and none without it", () => {
    expect(hooksPluginOf(new Set(["eslint-config-expo"]), null)).toEqual({ hooksPlugin: true, hooksSetState: true });
    expect(hooksPluginOf(new Set(), null)).toEqual({ hooksPlugin: false, hooksSetState: false });
  });
});

import { describe, expect, it } from "vitest";
import { routeGlobsFor, routerDir } from "./routes.js";

describe("expo router folder", () => {
  it("prefers src/app over app and returns null without either", () => {
    expect(routerDir(["app", "src/app"])).toBe("src/app");
    expect(routerDir(["app"])).toBe("app");
    expect(routerDir([])).toBeNull();
  });

  it("builds a glob that covers every file under the folder", () => {
    expect(routeGlobsFor("app")).toEqual(["app/**/*.{ts,tsx,js,jsx}"]);
  });
});

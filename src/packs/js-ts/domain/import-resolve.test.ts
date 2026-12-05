import { describe, expect, it } from "vitest";
import { normalizePath, parseAliases, resolveSpecifier } from "./import-resolve.js";

describe("resolveSpecifier", () => {
  const files = new Set(["src/a.ts", "src/dir/index.tsx", "src/lib/x.ts", "src/util.ts"]);
  const aliases = parseAliases({ "@/*": ["./src/*"] }, "");

  it("resolves relative paths, index files and .js to .ts", () => {
    expect(resolveSpecifier({ from: "src/a.ts", specifier: "./dir", files, aliases, baseUrl: null })).toBe("src/dir/index.tsx");
    expect(resolveSpecifier({ from: "src/lib/x.ts", specifier: "../util.js", files, aliases, baseUrl: null })).toBe("src/util.ts");
  });

  it("resolves tsconfig path aliases and leaves packages alone", () => {
    expect(resolveSpecifier({ from: "src/a.ts", specifier: "@/lib/x", files, aliases, baseUrl: null })).toBe("src/lib/x.ts");
    expect(resolveSpecifier({ from: "src/a.ts", specifier: "react", files, aliases, baseUrl: null })).toBeNull();
  });

  it("normalizes dot segments", () => {
    expect(normalizePath("src/./a/../b//c")).toBe("src/b/c");
  });
});

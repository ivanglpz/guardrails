import { describe, expect, it } from "vitest";
import { cycleMessage, extractImports, findCycleEdges } from "./import-graph.js";
import type { ImportGraph } from "./import-graph.js";

describe("extractImports", () => {
  it("finds static, side-effect, re-export and dynamic imports with their line", () => {
    const source = ['import a from "./a";', 'import { b } from "./b";', 'import "./side";', 'export * from "./re";', "const lazy = () => import('./lazy');"].join("\n");
    expect(extractImports(source)).toEqual([
      { specifier: "./a", line: 1 },
      { specifier: "./b", line: 2 },
      { specifier: "./re", line: 4 },
      { specifier: "./side", line: 3 },
      { specifier: "./lazy", line: 5 },
    ]);
  });

  it("skips type-only imports and commented ones", () => {
    const source = ['import type { T } from "./t";', 'import { type A, type B } from "./types";', '// import x from "./commented";', '/* import y from "./block"; */', 'import { type A, value } from "./mixed";'].join("\n");
    expect(extractImports(source).map((ref) => ref.specifier)).toEqual(["./mixed"]);
  });

  it("reads multi-line import clauses", () => {
    expect(extractImports('import {\n  a,\n  b,\n} from "./multi";')).toEqual([{ specifier: "./multi", line: 1 }]);
  });
});

describe("findCycleEdges", () => {
  const edge = (to: string, line = 1): { readonly to: string; readonly line: number } => ({ to, line });

  it("reports every edge that belongs to a cycle and none outside it", () => {
    const graph: ImportGraph = new Map([
      ["a.ts", [edge("b.ts", 3)]],
      ["b.ts", [edge("c.ts", 2), edge("leaf.ts", 5)]],
      ["c.ts", [edge("a.ts", 1)]],
      ["leaf.ts", []],
      ["entry.ts", [edge("a.ts")]],
    ]);
    expect(findCycleEdges(graph).map((found) => `${found.file}:${String(found.line)}->${found.to}`)).toEqual(["a.ts:3->b.ts", "b.ts:2->c.ts", "c.ts:1->a.ts"]);
  });

  it("reports a self import and ignores acyclic graphs", () => {
    expect(findCycleEdges(new Map([["a.ts", [edge("a.ts", 4)]]])).map((found) => found.line)).toEqual([4]);
    expect(findCycleEdges(new Map([["a.ts", [edge("b.ts")]], ["b.ts", []]]))).toEqual([]);
  });

  it("explains the cycle", () => {
    expect(cycleMessage({ file: "a.ts", line: 1, to: "b.ts" })).toContain("a.ts imports b.ts");
  });
});

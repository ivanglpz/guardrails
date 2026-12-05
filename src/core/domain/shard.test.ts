import { describe, expect, it } from "vitest";
import { isSourceFile, parseShard, pickShard, shardsFor } from "./shard.js";

describe("shard", () => {
  it("parses index/count and rejects anything else", () => {
    expect(parseShard("1/3")).toEqual({ index: 1, count: 3 });
    expect(parseShard("3/3")).toBeNull();
    expect(parseShard("0/0")).toBeNull();
    expect(parseShard("x")).toBeNull();
  });

  it("partitions the sorted files with no gap and no overlap", () => {
    const files = ["c.ts", "a.ts", "e.ts", "b.ts", "d.ts"];
    const parts = [0, 1, 2].map((index) => pickShard(files, { index, count: 3 }));
    expect(parts).toEqual([["a.ts", "d.ts"], ["b.ts", "e.ts"], ["c.ts"]]);
    expect(parts.flat().toSorted()).toEqual(files.toSorted());
  });

  it("shards only big repos and recognises source files", () => {
    expect(shardsFor(399)).toBe(1);
    expect(shardsFor(1800)).toBe(3);
    expect(isSourceFile("src/a.tsx")).toBe(true);
    expect(isSourceFile("README.md")).toBe(false);
  });
});

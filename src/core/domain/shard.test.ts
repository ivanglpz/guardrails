import { describe, expect, it } from "vitest";
import { isSourceFile, mergeShards, parseShard, parseShardFile, pickShard, shardsFor } from "./shard.js";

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

describe("shard counts", () => {
  const file = (index: number, counts: Readonly<Record<string, number>>): string => JSON.stringify({ version: 1, shard: { index, count: 3 }, packs: { "js-ts": counts } });

  it("sums the counts of every shard per pack and rule", () => {
    const files = [file(0, { a: 5, b: 1 }), file(1, { a: 4 }), file(2, { a: 3, b: 2 })].flatMap((text) => parseShardFile(text) ?? []);
    expect(mergeShards(files)).toEqual({ count: 3, missing: [], packs: { "js-ts": { a: 12, b: 3 } } });
  });

  it("reports the shards that are missing and ignores duplicates", () => {
    const files = [file(0, { a: 5 }), file(0, { a: 5 }), file(2, { a: 1 })].flatMap((text) => parseShardFile(text) ?? []);
    expect(mergeShards(files)).toEqual({ count: 3, missing: [1], packs: { "js-ts": { a: 6 } } });
  });

  it("rejects files that are not shard counts", () => {
    expect(parseShardFile("nope")).toBeNull();
    expect(parseShardFile(JSON.stringify({ shard: { index: 3, count: 3 }, packs: {} }))).toBeNull();
  });
});

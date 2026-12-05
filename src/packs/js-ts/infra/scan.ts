import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { findDisableDirectives } from "../domain/disables.js";
import type { JsTsData } from "../domain/data.js";

const SOURCE_EXTENSIONS: readonly string[] = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
const SKIPPED_DIRS: readonly string[] = ["node_modules", ".next", "dist", "build", "out", ".git", "coverage"];

export interface DisableFinding {
  readonly file: string;
  readonly line: number;
  readonly hasReason: boolean;
}

export function walk(root: string, rel: string): readonly string[] {
  const stat = statSync(join(root, rel), { throwIfNoEntry: false });
  if (stat === undefined) return [];
  if (stat.isFile()) return SOURCE_EXTENSIONS.some((extension) => rel.endsWith(extension)) ? [rel] : [];
  return readdirSync(join(root, rel))
    .filter((name) => !SKIPPED_DIRS.includes(name))
    .toSorted()
    .flatMap((name) => walk(root, rel === "" ? name : `${rel}/${name}`));
}

export function sourceRoots(data: JsTsData): readonly string[] {
  const roots = data.paths.sourceGlobs.map((glob) => glob.split("/**")[0] ?? "");
  return roots.length > 0 ? [...new Set(roots)] : [""];
}

export function scanDisableDirectives(root: string, data: JsTsData): readonly DisableFinding[] {
  return sourceRoots(data)
    .flatMap((dir) => walk(root, dir))
    .flatMap((file) => findDisableDirectives(readFileSync(join(root, file), "utf8")).map((found) => ({ file, ...found })));
}

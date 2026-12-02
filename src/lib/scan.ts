import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Profile } from "../types.js";

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
const SKIPPED_DIRS = ["node_modules", ".next", "dist", "build", "out", ".git", "coverage"];
const DIRECTIVE = /eslint-disable(?:-next-line|-line)?\b/;
const REASON = /\s--\s+\S/;

export interface DisableFinding {
  file: string;
  line: number;
  hasReason: boolean;
}

export function findDisableDirectives(text: string): { line: number; hasReason: boolean }[] {
  return text.split("\n").flatMap((content, index) => {
    const comment = /\/\/(.*)$|\/\*(.*?)\*\//.exec(content);
    const body = comment?.[1] ?? comment?.[2];
    if (body === undefined || !DIRECTIVE.test(body)) return [];
    return [{ line: index + 1, hasReason: REASON.test(body) }];
  });
}

function walk(root: string, rel: string): string[] {
  const path = join(root, rel);
  const stat = statSync(path, { throwIfNoEntry: false });
  if (stat === undefined) return [];
  if (stat.isFile()) return SOURCE_EXTENSIONS.some((extension) => rel.endsWith(extension)) ? [rel] : [];
  return readdirSync(path)
    .filter((name) => !SKIPPED_DIRS.includes(name))
    .sort()
    .flatMap((name) => walk(root, rel === "" ? name : `${rel}/${name}`));
}

export function sourceRoots(profile: Profile): string[] {
  const roots = profile.paths.sourceGlobs.map((glob) => glob.split("/**")[0] ?? "");
  return roots.length > 0 ? [...new Set(roots)] : [""];
}

export function scanDisableDirectives(root: string, profile: Profile): DisableFinding[] {
  return sourceRoots(profile)
    .flatMap((dir) => walk(root, dir))
    .flatMap((file) => findDisableDirectives(readFileSync(join(root, file), "utf8")).map((found) => ({ file, ...found })));
}

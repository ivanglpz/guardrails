import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Violation } from "../../../core/domain/diagnostics.js";
import { isRecord, objectAt } from "../../../core/domain/json.js";
import { readJsonRecord } from "../../../core/infra/fs.js";
import { cycleMessage, extractImports, findCycleEdges } from "../domain/import-graph.js";
import type { GraphEdge, ImportGraph } from "../domain/import-graph.js";
import { normalizePath, parseAliases, resolveSpecifier } from "../domain/import-resolve.js";
import type { PathAlias } from "../domain/import-resolve.js";
import { walk } from "./scan.js";

export const CYCLE_RULE = "import/no-cycle";

interface TsPaths {
  readonly aliases: readonly PathAlias[];
  readonly baseUrl: string | null;
}

const TEST_FILE = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:\/__tests__\/)/;

function dirOf(file: string): string {
  const slash = file.lastIndexOf("/");
  return slash < 0 ? "" : file.slice(0, slash);
}

function tsconfigChain(root: string, file: string, depth: number): readonly { readonly dir: string; readonly options: Readonly<Record<string, unknown>> }[] {
  const json = readJsonRecord(root, file);
  if (json === null || depth > 5) return [];
  const parent = typeof json["extends"] === "string" && json["extends"].startsWith(".") ? normalizePath(`${dirOf(file)}/${json["extends"]}`) : null;
  const parentFile = parent === null ? null : parent.endsWith(".json") ? parent : `${parent}.json`;
  return [...(parentFile === null ? [] : tsconfigChain(root, parentFile, depth + 1)), { dir: dirOf(file), options: objectAt(json, "compilerOptions") }];
}

function readTsPaths(root: string): TsPaths {
  const chain = tsconfigChain(root, "tsconfig.json", 0);
  const baseUrl = chain.reduce<string | null>((acc, entry) => (typeof entry.options["baseUrl"] === "string" ? normalizePath(`${entry.dir}/${entry.options["baseUrl"]}`) : acc), null);
  const aliases = chain.flatMap((entry) => {
    const paths = entry.options["paths"];
    if (!isRecord(paths)) return [];
    const base = typeof entry.options["baseUrl"] === "string" ? normalizePath(`${entry.dir}/${entry.options["baseUrl"]}`) : entry.dir;
    return parseAliases(paths, base);
  });
  return { aliases, baseUrl };
}

function buildGraph(root: string, files: readonly string[], tsPaths: TsPaths): ImportGraph {
  const known = new Set(files);
  return new Map(
    files.map((file): readonly [string, readonly GraphEdge[]] => {
      const refs = extractImports(readFileSync(join(root, file), "utf8"));
      const edges = refs.flatMap((ref) => {
        const to = resolveSpecifier({ from: file, specifier: ref.specifier, files: known, aliases: tsPaths.aliases, baseUrl: tsPaths.baseUrl });
        return to === null ? [] : [{ to, line: ref.line }];
      });
      return [file, edges];
    }),
  );
}

function inRoots(file: string, roots: readonly string[]): boolean {
  return roots.some((dir) => dir === "" || file === dir || file.startsWith(`${dir}/`));
}

export function scanCycles(root: string, sourceRoots: readonly string[], severity: "error" | "warn"): readonly Violation[] | null {
  try {
    const files = walk(root, "").filter((file) => !TEST_FILE.test(file));
    const graph = buildGraph(root, files, readTsPaths(root));
    return findCycleEdges(graph)
      .filter((edge) => inRoots(edge.file, sourceRoots))
      .map((edge) => ({ file: edge.file, line: edge.line, column: 1, rule: CYCLE_RULE, message: cycleMessage(edge), severity }));
  } catch {
    return null;
  }
}

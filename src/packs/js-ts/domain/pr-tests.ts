import { COLOCATED_LOCATION } from "../../../core/domain/config.js";
import type { TestsLocation } from "../../../core/domain/config.js";

const LOGIC_EXTENSIONS = ["ts", "mts", "cts", "js", "mjs", "cjs"] as const;
const EXEMPT_DIRS: readonly string[] = ["infra", "app", "node_modules", "dist", "scripts", "eslint", "catalog-assets", "fixtures", "__mocks__", "__tests__", ".guardrails", ".github", ".claude", ".githooks"];
const EXEMPT_NAMES: readonly string[] = ["index", "cli", "main", "types", "styles", "style", "theme"];

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
const extensionOf = (name: string): string => name.slice(name.lastIndexOf(".") + 1);
const stemOf = (name: string): string => name.slice(0, name.indexOf("."));

function isExempt(path: string, location: TestsLocation): boolean {
  const name = nameOf(path);
  const stem = stemOf(name);
  const dirs = path.split("/").slice(0, -1);
  return (
    name.endsWith(".d.ts") ||
    /\.(test|spec|config|types|styles|style)\./.test(name) ||
    EXEMPT_NAMES.includes(stem) ||
    dirs.some((dir) => EXEMPT_DIRS.includes(dir)) ||
    (location.kind === "mirror" && (path === location.dir || path.startsWith(`${location.dir}/`)))
  );
}

export function isLogicFile(path: string, location: TestsLocation = COLOCATED_LOCATION): boolean {
  return (LOGIC_EXTENSIONS as readonly string[]).includes(extensionOf(nameOf(path))) && !isExempt(path, location);
}

const TEST_EXTENSIONS = [...LOGIC_EXTENSIONS, "tsx", "jsx"] as const;

function candidatesIn(dir: string, stem: string): readonly string[] {
  return ["test", "spec"].flatMap((kind) => TEST_EXTENSIONS.map((ext) => `${dir}${stem}.${kind}.${ext}`));
}

export function testCandidates(path: string, location: TestsLocation = COLOCATED_LOCATION): readonly string[] {
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  const stem = nameOf(path).slice(0, nameOf(path).lastIndexOf("."));
  if (location.kind === "colocated") return candidatesIn(dir, stem);
  const stripped = dir.includes("/") ? dir.slice(dir.indexOf("/") + 1) : "";
  return [...candidatesIn(`${location.dir}/${dir}`, stem), ...candidatesIn(`${location.dir}/${stripped}`, stem)];
}

export const isTypeOnly = (source: string): boolean => !/\b(function|class|const|let|var|enum)\b|=>/.test(source.replace(/^\s*import .*$/gm, ""));

export function missingTests(changed: readonly string[], present: (path: string) => boolean, source: (path: string) => string, location: TestsLocation = COLOCATED_LOCATION): readonly string[] {
  return changed.filter((path) => isLogicFile(path, location) && !testCandidates(path, location).some(present) && !isTypeOnly(source(path)));
}

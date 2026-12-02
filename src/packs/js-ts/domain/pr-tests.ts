const LOGIC_EXTENSIONS = ["ts", "mts", "cts", "js", "mjs", "cjs"] as const;
const EXEMPT_DIRS: readonly string[] = ["infra", "app", "node_modules", "dist", "scripts", "eslint", "catalog-assets", "fixtures", "__mocks__", "__tests__", ".guardrails", ".github", ".claude", ".githooks"];
const EXEMPT_NAMES: readonly string[] = ["index", "cli", "main", "types", "styles", "style", "theme"];

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
const extensionOf = (name: string): string => name.slice(name.lastIndexOf(".") + 1);
const stemOf = (name: string): string => name.slice(0, name.indexOf("."));

function isExempt(path: string): boolean {
  const name = nameOf(path);
  const stem = stemOf(name);
  const dirs = path.split("/").slice(0, -1);
  return (
    name.endsWith(".d.ts") ||
    /\.(test|spec|config|types|styles|style)\./.test(name) ||
    EXEMPT_NAMES.includes(stem) ||
    dirs.some((dir) => EXEMPT_DIRS.includes(dir))
  );
}

export function isLogicFile(path: string): boolean {
  return (LOGIC_EXTENSIONS as readonly string[]).includes(extensionOf(nameOf(path))) && !isExempt(path);
}

export function testCandidates(path: string): readonly string[] {
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  const stem = nameOf(path).slice(0, nameOf(path).lastIndexOf("."));
  return ["test", "spec"].flatMap((kind) => [...LOGIC_EXTENSIONS, "tsx", "jsx"].map((ext) => `${dir}${stem}.${kind}.${ext}`));
}

export const isTypeOnly = (source: string): boolean => !/\b(function|class|const|let|var|enum)\b|=>/.test(source.replace(/^\s*import .*$/gm, ""));

export function missingTests(changed: readonly string[], present: (path: string) => boolean, source: (path: string) => string = () => ""): readonly string[] {
  return changed.filter((path) => isLogicFile(path) && !testCandidates(path).some(present) && !isTypeOnly(source(path)));
}

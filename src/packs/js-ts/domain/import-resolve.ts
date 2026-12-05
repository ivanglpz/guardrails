const EXTENSIONS: readonly string[] = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const JS_TO_TS: Readonly<Record<string, readonly string[]>> = { ".js": [".ts", ".tsx"], ".jsx": [".tsx"], ".mjs": [".mts"], ".cjs": [".cts"] };

export interface PathAlias {
  readonly prefix: string;
  readonly suffix: string;
  readonly wildcard: boolean;
  readonly targets: readonly string[];
}

export function normalizePath(path: string): string {
  return path
    .split("/")
    .reduce<readonly string[]>((acc, part) => {
      if (part === "" || part === ".") return acc;
      return part === ".." ? acc.slice(0, -1) : [...acc, part];
    }, [])
    .join("/");
}

export function parseAliases(paths: Readonly<Record<string, unknown>>, baseDir: string): readonly PathAlias[] {
  return Object.entries(paths).flatMap(([pattern, targets]) => {
    if (!Array.isArray(targets)) return [];
    const star = pattern.indexOf("*");
    const list = (targets as readonly unknown[]).filter((target): target is string => typeof target === "string").map((target) => normalizePath(`${baseDir}/${target}`));
    return [{ prefix: star < 0 ? pattern : pattern.slice(0, star), suffix: star < 0 ? "" : pattern.slice(star + 1), wildcard: star >= 0, targets: list }];
  });
}

function fileCandidates(base: string): readonly string[] {
  const dot = base.lastIndexOf(".");
  const extension = dot > base.lastIndexOf("/") ? base.slice(dot) : "";
  const swapped = (JS_TO_TS[extension] ?? []).map((replacement) => base.slice(0, dot) + replacement);
  return [base, ...swapped, ...EXTENSIONS.map((suffix) => base + suffix), ...EXTENSIONS.map((suffix) => `${base}/index${suffix}`)];
}

function aliasTargets(specifier: string, aliases: readonly PathAlias[]): readonly string[] {
  return aliases.flatMap((alias) => {
    const matches = alias.wildcard ? specifier.startsWith(alias.prefix) && specifier.endsWith(alias.suffix) && specifier.length >= alias.prefix.length + alias.suffix.length : specifier === alias.prefix;
    const middle = alias.wildcard ? specifier.slice(alias.prefix.length, specifier.length - alias.suffix.length) : "";
    return matches ? alias.targets.map((target) => target.replace("*", middle)) : [];
  });
}

export interface ResolveInput {
  readonly from: string;
  readonly specifier: string;
  readonly files: ReadonlySet<string>;
  readonly aliases: readonly PathAlias[];
  readonly baseUrl: string | null;
}

export function resolveSpecifier(input: ResolveInput): string | null {
  const { from, specifier } = input;
  const slash = from.lastIndexOf("/");
  const dir = slash < 0 ? "" : from.slice(0, slash);
  const relative = specifier.startsWith("./") || specifier.startsWith("../") || specifier === "." || specifier === "..";
  const bases = relative ? [normalizePath(`${dir}/${specifier}`)] : [...aliasTargets(specifier, input.aliases), ...(input.baseUrl === null ? [] : [normalizePath(`${input.baseUrl}/${specifier}`)])];
  return bases.flatMap(fileCandidates).find((candidate) => input.files.has(candidate)) ?? null;
}

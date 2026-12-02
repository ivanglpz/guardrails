import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const ALLOWED = [/^dist\//, /^catalog-assets\//, /^README\.md$/, /^LICENSE$/, /^package\.json$/];
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]s$/;
const SOURCE_EXTENSIONS = [".ts", ".tsx"];

function hasSource(distPath) {
  const base = distPath.replace(/^dist\//, "src/").replace(/\.js$/, "");
  return SOURCE_EXTENSIONS.some((extension) => existsSync(`${base}${extension}`));
}

function problemsOf(path) {
  if (TEST_FILE.test(path)) return ["es un test"];
  if (!ALLOWED.some((pattern) => pattern.test(path))) return ["no es de dist, catalog-assets, README ni LICENSE"];
  if (path.startsWith("dist/") && path.endsWith(".js") && !hasSource(path)) return ["no tiene fuente en src: es un resto de un build anterior"];
  return [];
}

const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8" });
const [{ files }] = JSON.parse(output);
const found = files.flatMap((file) => problemsOf(file.path).map((problem) => `  ${file.path}: ${problem}`));

if (found.length > 0) {
  console.error(["check-pack: el paquete npm incluye archivos que no deben publicarse:", ...found, "Arreglo: corre `pnpm run build` (limpia dist antes de compilar) y revisa `files` en package.json."].join("\n"));
  process.exit(1);
}

console.log(`check-pack: ${String(files.length)} archivos, todos permitidos`);

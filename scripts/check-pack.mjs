import { execFileSync } from "node:child_process";

const DIST_TEST = /^dist\/.*\.(test|spec)\./;
const ALLOWED = [/^dist\//, /^catalog-assets\//, /^README\.md$/, /^LICENSE$/, /^package\.json$/];

const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { encoding: "utf8" });
const [{ files }] = JSON.parse(output);
const unexpected = files.map((file) => file.path).filter((path) => DIST_TEST.test(path) || !ALLOWED.some((pattern) => pattern.test(path)));

if (unexpected.length > 0) {
  console.error(
    ["check-pack: el paquete npm incluye archivos que no deben publicarse:", ...unexpected.map((path) => `  ${path}`), "Arreglo: deja en `files` de package.json solo dist y catalog-assets, y excluye los tests con .npmignore o `!` en files."].join("\n"),
  );
  process.exit(1);
}

console.log(`check-pack: ${String(files.length)} archivos, todos permitidos`);

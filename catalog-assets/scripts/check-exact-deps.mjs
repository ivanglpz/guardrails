import { readFileSync } from "node:fs";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const PROTOCOL_VERSION = /^(workspace|link|file|npm|catalog):/;

function findLooseDependencies(pkg) {
  return DEPENDENCY_FIELDS.flatMap((field) =>
    Object.entries(pkg[field] ?? {})
      .filter(([, range]) => !EXACT_VERSION.test(range) && !PROTOCOL_VERSION.test(range))
      .map(([name, range]) => ({ field, name, range })),
  );
}

const loose = findLooseDependencies(JSON.parse(readFileSync("package.json", "utf8")));

if (loose.length > 0) {
  console.error(
    [
      "check-exact-deps: package.json tiene versiones con rango. Todo el repo va con versión exacta para que el lockfile y package.json digan lo mismo y una actualización sea siempre un cambio explícito.",
      ...loose.map(({ field, name, range }) => `  ${field}.${name}: "${range}"`),
      "Arreglo: escribe la versión exacta que tiene el lockfile (sin ^ ni ~), o instala con `pnpm add --save-exact <paquete>@<versión>`.",
    ].join("\n"),
  );
  process.exit(1);
}

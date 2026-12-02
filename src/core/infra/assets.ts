import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "catalog-assets");

export function readAsset(rel: string): string {
  return readFileSync(join(ASSETS_DIR, rel), "utf8");
}

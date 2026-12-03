import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";

export function sha256(parts: readonly string[]): string {
  const hash = createHash("sha256");
  parts.forEach((part) => hash.update(part));
  return hash.digest("hex");
}

export function repoKey(root: string): string {
  return sha256([realpathSync(root)]).slice(0, 16);
}

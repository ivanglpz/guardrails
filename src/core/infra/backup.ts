import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { runSync } from "./exec.js";
import { readText, writeManaged } from "./fs.js";
import type { Change } from "../domain/types.js";

export const BACKUP_DIR = ".guardrails/backup";

export function backupFiles(root: string, paths: readonly string[]): readonly string[] {
  return paths
    .filter((path) => existsSync(join(root, path)) && !existsSync(join(root, BACKUP_DIR, path)))
    .map((path) => {
      const target = join(root, BACKUP_DIR, path);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(root, path), target);
      return `${BACKUP_DIR}/${path}`;
    });
}

export function ensureLines(root: string, rel: string, lines: readonly string[]): Change {
  const current = readText(root, rel) ?? "";
  const present = new Set(current.split("\n").map((line) => line.trim()));
  const missing = lines.filter((line) => !present.has(line));
  if (missing.length === 0) return { path: rel, action: "unchanged" };
  const base = current === "" || current.endsWith("\n") ? current : `${current}\n`;
  return writeManaged(root, rel, `${base}${missing.join("\n")}\n`);
}

export function runShellSync(root: string, command: string): { readonly status: number; readonly output: string } {
  const result = spawnShell(root, command);
  return { status: result.status, output: `${result.stdout}${result.stderr}`.trim().split("\n").slice(-8).join("\n") };
}

function spawnShell(root: string, command: string): ReturnType<typeof runSync> {
  return runSync("sh", ["-c", command], root);
}

import { join } from "node:path";
import { exists } from "./fs.js";
import { run } from "./exec.js";

export interface TscDiagnostic {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

const LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

export function parseTscOutput(output: string): TscDiagnostic[] {
  return output.split("\n").flatMap((raw) => {
    const match = LINE.exec(raw.trim());
    if (match === null) return [];
    return [{ file: match[1] ?? "", line: Number(match[2]), column: Number(match[3]), code: match[4] ?? "", message: match[5] ?? "" }];
  });
}

export function runTsc(root: string): { ran: boolean; diagnostics: TscDiagnostic[]; error: string | null } {
  if (!exists(root, "node_modules/.bin/tsc")) return { ran: false, diagnostics: [], error: "tsc is not installed in node_modules" };
  const result = run(join(root, "node_modules", ".bin", "tsc"), ["--noEmit", "--pretty", "false"], root);
  const diagnostics = parseTscOutput(`${result.stdout}\n${result.stderr}`);
  if (result.status !== 0 && diagnostics.length === 0) return { ran: false, diagnostics, error: (result.stdout || result.stderr).trim().slice(0, 500) };
  return { ran: true, diagnostics, error: null };
}

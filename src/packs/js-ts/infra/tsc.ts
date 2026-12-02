import { join } from "node:path";
import { parseTscOutput } from "../domain/diagnostics-js.js";
import type { TscDiagnostic } from "../domain/diagnostics-js.js";
import { exists } from "../../../core/infra/fs.js";
import { runAsync, runSync } from "../../../core/infra/exec.js";
import type { ExecResult } from "../../../core/infra/exec.js";

export interface TscOutcome {
  readonly ran: boolean;
  readonly diagnostics: readonly TscDiagnostic[];
  readonly error: string | null;
}

const ARGS = ["--noEmit", "--pretty", "false"] as const;
const MISSING: TscOutcome = Object.freeze({ ran: false, diagnostics: [], error: "tsc is not installed in node_modules" });

function bin(root: string): string {
  return join(root, "node_modules", ".bin", "tsc");
}

function toOutcome(result: ExecResult): TscOutcome {
  const diagnostics = parseTscOutput(`${result.stdout}\n${result.stderr}`);
  if (result.status !== 0 && diagnostics.length === 0) return { ran: false, diagnostics, error: (result.stdout || result.stderr).trim().slice(0, 500) };
  return { ran: true, diagnostics, error: null };
}

export function runTsc(root: string): TscOutcome {
  return exists(root, "node_modules/.bin/tsc") ? toOutcome(runSync(bin(root), ARGS, root)) : MISSING;
}

export async function runTscAsync(root: string): Promise<TscOutcome> {
  return exists(root, "node_modules/.bin/tsc") ? toOutcome(await runAsync(bin(root), ARGS, root)) : MISSING;
}

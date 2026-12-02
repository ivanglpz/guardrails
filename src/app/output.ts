import type { AppError } from "../domain/errors.js";
import { exitCodeOf } from "../domain/errors.js";
import type { CommandOutput } from "../domain/types.js";

export interface Emitted {
  readonly stdout: string;
  readonly stderr: string;
  readonly exit: number;
}

export function emitResult(command: string, result: CommandOutput, json: boolean, timingMs: number): Emitted {
  if (json) {
    return { stdout: `${JSON.stringify({ ok: result.exit === 0, command, exit: result.exit, timingMs, ...result.data }, null, 2)}\n`, stderr: "", exit: result.exit };
  }
  return { stdout: `${result.text}\n`, stderr: "", exit: result.exit };
}

export function emitError(command: string, error: AppError, json: boolean, timingMs: number): Emitted {
  const exit = exitCodeOf(error.code);
  if (json) {
    const payload = { ok: false, command, exit, timingMs, error };
    return { stdout: `${JSON.stringify(payload, null, 2)}\n`, stderr: "", exit };
  }
  const where = [error.file === undefined ? null : `file: ${error.file}`, error.rule === undefined ? null : `rule: ${error.rule}`].filter((part) => part !== null);
  const lines = [`error[${error.code}]: ${error.message}`, ...where.map((part) => `  ${part}`), `  fix: ${error.fix}`];
  return { stdout: "", stderr: `${lines.join("\n")}\n`, exit };
}

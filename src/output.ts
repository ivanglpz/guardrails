import { GuardrailsError } from "./errors.js";
import type { CommandResult } from "./types.js";

export interface Emitted {
  stdout: string;
  stderr: string;
  exit: number;
}

export function emitResult(command: string, result: CommandResult, json: boolean): Emitted {
  if (json) {
    return { stdout: `${JSON.stringify({ ok: result.exit === 0, command, exit: result.exit, ...result.data }, null, 2)}\n`, stderr: "", exit: result.exit };
  }
  return { stdout: `${result.text}\n`, stderr: "", exit: result.exit };
}

export function emitError(command: string, error: unknown, json: boolean): Emitted {
  const known = error instanceof GuardrailsError;
  const code = known ? error.code : "internal";
  const message = error instanceof Error ? error.message : String(error);
  const details = known ? error.details : { fix: "Report this as a bug in guardrails with the command you ran." };
  const exit = known ? error.exit : 4;
  if (json) {
    const payload = { ok: false, command, exit, error: { code, message, ...details } };
    return { stdout: `${JSON.stringify(payload, null, 2)}\n`, stderr: "", exit };
  }
  const where = [details.file ? `file: ${details.file}` : null, "rule" in details && details.rule ? `rule: ${details.rule}` : null].filter((part) => part !== null);
  const lines = [`error[${code}]: ${message}`, ...where.map((part) => `  ${part}`), `  fix: ${details.fix}`];
  return { stdout: "", stderr: `${lines.join("\n")}\n`, exit };
}

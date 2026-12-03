export type ErrorCode =
  | "usage"
  | "unknown-constraint"
  | "no-pack"
  | "unknown-pack"
  | "not-applicable"
  | "conflict"
  | "missing-dependency"
  | "unsupported-config"
  | "invalid-name"
  | "busy"
  | "verify-failed"
  | "internal";

export type ExitCode = 0 | 1 | 2 | 3 | 4;

export const EXIT = Object.freeze({ ok: 0, findings: 1, usage: 2, precondition: 3, verify: 4 } as const);

export interface ErrorDetails {
  readonly file?: string;
  readonly rule?: string;
  readonly fix: string;
}

export interface AppError {
  readonly code: ErrorCode;
  readonly message: string;
  readonly file?: string;
  readonly rule?: string;
  readonly fix: string;
}

const EXIT_BY_CODE: Readonly<Record<ErrorCode, ExitCode>> = Object.freeze({
  usage: EXIT.usage,
  "unknown-constraint": EXIT.usage,
  "invalid-name": EXIT.usage,
  "no-pack": EXIT.precondition,
  "unknown-pack": EXIT.precondition,
  "not-applicable": EXIT.precondition,
  conflict: EXIT.precondition,
  "missing-dependency": EXIT.precondition,
  "unsupported-config": EXIT.precondition,
  busy: EXIT.precondition,
  "verify-failed": EXIT.verify,
  internal: EXIT.verify,
});

export function appError(code: ErrorCode, message: string, details: ErrorDetails): AppError {
  return { code, message, ...details };
}

export function exitCodeOf(code: ErrorCode): ExitCode {
  return EXIT_BY_CODE[code];
}

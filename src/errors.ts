import type { ErrorCode, ExitCode } from "./types.js";
import { EXIT } from "./types.js";

export interface ErrorDetails {
  file?: string;
  rule?: string;
  fix: string;
}

const EXIT_BY_CODE: Record<ErrorCode, ExitCode> = {
  usage: EXIT.usage,
  "unknown-constraint": EXIT.usage,
  "invalid-name": EXIT.usage,
  "no-package-json": EXIT.precondition,
  "no-profile": EXIT.precondition,
  "not-applicable": EXIT.precondition,
  conflict: EXIT.precondition,
  "missing-dependency": EXIT.precondition,
  "unsupported-config": EXIT.precondition,
  "verify-failed": EXIT.verify,
};

export class GuardrailsError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails;

  constructor(code: ErrorCode, message: string, details: ErrorDetails) {
    super(message);
    this.name = "GuardrailsError";
    this.code = code;
    this.details = details;
  }

  get exit(): ExitCode {
    return EXIT_BY_CODE[this.code];
  }
}

export interface Violation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly rule: string;
  readonly message: string;
  readonly severity: "error" | "warn";
}

export interface Diagnostic extends Violation {
  readonly tool: string;
  readonly fix: string;
}

export function capped<T>(items: readonly T[], limit: number): { readonly items: readonly T[]; readonly truncated: boolean } {
  return { items: items.slice(0, limit), truncated: items.length > limit };
}

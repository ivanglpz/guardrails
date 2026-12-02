import type { Protection } from "./protection.js";

export interface CoreFailingInput {
  readonly packFailing: readonly string[];
  readonly protection: Protection;
  readonly notInstalled: number;
}

export function failingReasons(input: CoreFailingInput): readonly string[] {
  return [
    ...input.packFailing,
    ...(input.protection.status === "missing" ? [`base branch protection incomplete: ${input.protection.missing.join(", ")}`] : []),
    ...(input.notInstalled > 0 ? [`${input.notInstalled} constraints not installed (guardrails plan)`] : []),
  ];
}

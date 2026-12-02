import type { JsonObject } from "../../../core/domain/types.js";

export const STRICT_OPTIONS = Object.freeze({
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  noImplicitOverride: true,
  noImplicitReturns: true,
  noFallthroughCasesInSwitch: true,
} as const);

export function missingStrictOptions(compilerOptions: JsonObject): readonly string[] {
  return Object.entries(STRICT_OPTIONS)
    .filter(([name, value]) => compilerOptions[name] !== value)
    .map(([name]) => name);
}

import type { Pack } from "../../../core/domain/pack.js";

export function fixesFor(packs: readonly Pack[]): Readonly<Record<string, string>> {
  return packs.reduce<Readonly<Record<string, string>>>((all, pack) => ({ ...all, ...pack.fixes }), {});
}

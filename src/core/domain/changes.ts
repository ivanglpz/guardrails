import type { Change } from "./types.js";

const RANK: Readonly<Record<Change["action"], number>> = { created: 2, updated: 1, unchanged: 0 };

export function mergeChanges(changes: readonly Change[]): readonly Change[] {
  const byPath = changes.reduce<Readonly<Record<string, Change>>>((merged, change) => {
    const current = merged[change.path];
    return current !== undefined && RANK[current.action] >= RANK[change.action] ? merged : { ...merged, [change.path]: change };
  }, {});
  return Object.values(byPath);
}

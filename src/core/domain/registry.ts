import { appError } from "./errors.js";
import type { AppError } from "./errors.js";
import type { Facts } from "./facts.js";
import type { Pack } from "./pack.js";
import { err, map, ok } from "./result.js";
import type { Result } from "./result.js";
import type { ActivePack } from "./types.js";

export const ACTIVATION_THRESHOLD = 0.5;

export interface Resolution {
  readonly packs: readonly Pack[];
  readonly active: readonly ActivePack[];
}

function byId(registry: readonly Pack[], id: string): Pack | undefined {
  return registry.find((pack) => pack.id === id);
}

function closure(registry: readonly Pack[], seeds: readonly string[]): Result<readonly string[], AppError> {
  const missing = seeds.flatMap((id) => byId(registry, id)?.extends ?? []).filter((id) => byId(registry, id) === undefined);
  if (missing.length > 0) {
    return err(appError("unknown-pack", `a pack extends "${missing[0] ?? ""}" which is not registered`, { file: "src/packs/index.ts", fix: "Register the missing pack in src/packs/index.ts or remove it from `extends`." }));
  }
  const next = [...new Set([...seeds, ...seeds.flatMap((id) => byId(registry, id)?.extends ?? [])])];
  return next.length === seeds.length ? ok(next) : closure(registry, next);
}

function depth(registry: readonly Pack[], id: string, seen: readonly string[]): number {
  const pack = byId(registry, id);
  if (pack === undefined || seen.includes(id)) return 0;
  return pack.extends.reduce((max, parent) => Math.max(max, depth(registry, parent, [...seen, id]) + 1), 0);
}

export function resolvePacks(registry: readonly Pack[], facts: Facts): Result<Resolution, AppError> {
  const detections = registry.map((pack) => ({ id: pack.id, detection: pack.detect(facts) }));
  const direct = detections.filter((entry) => entry.detection.confidence >= ACTIVATION_THRESHOLD).map((entry) => entry.id);
  return map(closure(registry, direct), (ids) => {
    const packs = registry.filter((pack) => ids.includes(pack.id)).toSorted((a, b) => depth(registry, a.id, []) - depth(registry, b.id, []));
    const active = packs.map((pack) => {
      const found = detections.find((entry) => entry.id === pack.id)?.detection;
      return { id: pack.id, confidence: found?.confidence ?? 1, evidence: found?.evidence ?? [] };
    });
    return { packs, active };
  });
}

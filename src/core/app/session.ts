import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import type { Pack } from "../domain/pack.js";
import { deriveProfile } from "../domain/profile.js";
import { resolvePacks } from "../domain/registry.js";
import { andThen, err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { Profile } from "../domain/types.js";
import { readFacts } from "../infra/facts.js";

export const PROFILE_PATH = ".guardrails/profile.json";

export interface Session {
  readonly root: string;
  readonly profile: Profile;
  readonly packs: readonly Pack[];
}

export function buildSession(root: string, registry: readonly Pack[]): Result<Session, AppError> {
  const facts = readFacts(root, registry.map((pack) => pack.probe));
  return andThen(resolvePacks(registry, facts), (resolution) => {
    if (resolution.packs.length === 0) {
      return err(
        appError("no-pack", "no supported ecosystem detected in the target directory", {
          fix: `Run guardrails from the repo root, or pass --cwd <repo-root>. Registered packs: ${registry.map((pack) => `${pack.id} (${pack.title})`).join("; ")}.`,
        }),
      );
    }
    const packs = resolution.packs.filter((pack) => resolution.active.some((active) => active.id === pack.id));
    return ok({ root, packs, profile: deriveProfile(facts, packs, resolution.active) });
  });
}

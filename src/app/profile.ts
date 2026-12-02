import { appError } from "../domain/errors.js";
import type { AppError } from "../domain/errors.js";
import { deriveProfile } from "../domain/profile.js";
import { err, ok } from "../domain/result.js";
import type { Result } from "../domain/result.js";
import type { Profile } from "../domain/types.js";
import { readFacts } from "../infra/facts.js";

export const PROFILE_PATH = ".guardrails/profile.json";

export function buildProfile(root: string): Result<Profile, AppError> {
  const facts = readFacts(root);
  if (facts.pkg === null) {
    return err(appError("no-package-json", "no readable package.json in the target directory", { file: "package.json", fix: "Run guardrails from the repo root, or pass --cwd <repo-root>." }));
  }
  return ok(deriveProfile(facts, facts.pkg));
}

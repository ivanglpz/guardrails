import type { AppError } from "../../domain/errors.js";
import { EXIT } from "../../domain/errors.js";
import { stringifyJson } from "../../domain/json.js";
import type { Pack } from "../../domain/pack.js";
import { summarizeProfile } from "../../domain/profile.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { writeManaged } from "../../infra/fs.js";
import { PROFILE_PATH, buildSession } from "../session.js";

export function detectCommand(root: string, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  return map(buildSession(root, registry), ({ profile, packs }) => {
    const change = writeManaged(root, PROFILE_PATH, stringifyJson(profile));
    return {
      exit: EXIT.ok,
      data: { packs: profile.packs, profile, profilePath: PROFILE_PATH, change: change.action, next: "guardrails plan --json" },
      text: `${summarizeProfile(profile, packs)}\nprofile ${change.action}: ${PROFILE_PATH}\nnext: guardrails plan`,
    };
  });
}

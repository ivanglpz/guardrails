import type { AppError } from "../../domain/errors.js";
import { EXIT } from "../../domain/errors.js";
import { summarizeProfile } from "../../domain/profile.js";
import { stringifyJson } from "../../domain/json.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { writeManaged } from "../../infra/fs.js";
import { PROFILE_PATH, buildProfile } from "../profile.js";

export function detectCommand(root: string): Result<CommandOutput, AppError> {
  return map(buildProfile(root), (profile) => {
    const change = writeManaged(root, PROFILE_PATH, stringifyJson(profile));
    return {
      exit: EXIT.ok,
      data: { profile, profilePath: PROFILE_PATH, change: change.action, next: "guardrails plan --json" },
      text: `${summarizeProfile(profile)}\nprofile ${change.action}: ${PROFILE_PATH}\nnext: guardrails plan`,
    };
  });
}

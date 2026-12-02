import type { CommandResult } from "../types.js";
import { EXIT } from "../types.js";
import { writeManaged } from "../lib/fs.js";
import { stringifyJson } from "../lib/json.js";
import { PROFILE_PATH, buildProfile, summarizeProfile } from "../profile/detect.js";

export function detectCommand(root: string): CommandResult {
  const profile = buildProfile(root);
  const change = writeManaged(root, PROFILE_PATH, stringifyJson(profile));
  return {
    exit: EXIT.ok,
    data: { profile, profilePath: PROFILE_PATH, change: change.action, next: "guardrails plan --json" },
    text: `${summarizeProfile(profile)}\nprofile ${change.action}: ${PROFILE_PATH}\nnext: guardrails plan`,
  };
}

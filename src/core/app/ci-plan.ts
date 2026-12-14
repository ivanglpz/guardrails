import type { Commands, Pack } from "../domain/pack.js";
import type { Profile } from "../domain/types.js";
import type { CiPlan } from "../domain/workflows.js";

export function commandsOf(packs: readonly Pack[]): Commands | null {
  return packs.map((pack) => pack.commands).find((commands) => commands !== null) ?? null;
}

const STATUS_ARGS = "pr-status --json --comment --ignore status --ignore-pending";

export function ciPlan(profile: Profile, packs: readonly Pack[], shards = 1): CiPlan {
  const contributions = packs.flatMap((pack) => (pack.ci === null ? [] : [pack.ci]));
  return {
    setup: contributions.flatMap((ci) => ci.setup(profile)),
    steps: contributions.flatMap((ci) => ci.steps(profile)),
    ciSteps: contributions.flatMap((ci) => (ci.ciSteps ?? ci.steps)(profile)),
    shards,
    cliCheck: commandsOf(packs)?.exec(profile, "guardrails", "check --json") ?? "guardrails check --json",
    cliRatchet: commandsOf(packs)?.exec(profile, "guardrails", "ratchet guardrails-ratchet/*.json --json") ?? "guardrails ratchet guardrails-ratchet/*.json --json",
    cliStatus: commandsOf(packs)?.exec(profile, "guardrails", STATUS_ARGS) ?? `guardrails ${STATUS_ARGS}`,
    dependabot: contributions.flatMap((ci) => ci.dependabot(profile)),
  };
}

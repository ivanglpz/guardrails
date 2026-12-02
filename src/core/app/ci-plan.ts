import type { Commands, Pack } from "../domain/pack.js";
import type { Profile } from "../domain/types.js";
import type { CiPlan } from "../domain/workflows.js";

export function commandsOf(packs: readonly Pack[]): Commands | null {
  return packs.map((pack) => pack.commands).find((commands) => commands !== null) ?? null;
}

export function ciPlan(profile: Profile, packs: readonly Pack[]): CiPlan {
  const contributions = packs.flatMap((pack) => (pack.ci === null ? [] : [pack.ci]));
  return {
    setup: contributions.flatMap((ci) => ci.setup(profile)),
    steps: contributions.flatMap((ci) => ci.steps(profile)),
    cliCheck: commandsOf(packs)?.exec(profile, "guardrails", "check --json") ?? "guardrails check --json",
    dependabot: contributions.flatMap((ci) => ci.dependabot(profile)),
  };
}

import type { Facts } from "./facts.js";
import { parseRemote } from "./remote.js";
import type { Pack } from "./pack.js";
import type { ActivePack, Profile } from "./types.js";

export function deriveProfile(facts: Facts, packs: readonly Pack[], active: readonly ActivePack[]): Profile {
  return {
    version: 2,
    name: facts.rootName,
    packs: active,
    stack: Object.fromEntries(packs.map((pack) => [pack.id, pack.profile(facts)])),
    git: {
      isRepo: facts.git.isRepo,
      hooksPath: facts.git.hooksPath,
      baseBranch: facts.git.baseBranch,
      remote: facts.git.originUrl === null ? null : parseRemote(facts.git.originUrl),
    },
    ci: { github: facts.workflows.length > 0, workflows: facts.workflows },
    claude: { dir: facts.present.includes(".claude"), settings: facts.present.includes(".claude/settings.json") },
    agentsMd: facts.present.includes("AGENTS.md"),
    config: facts.config,
  };
}

export function summarizeProfile(profile: Profile, packs: readonly Pack[]): string {
  return [
    `${profile.name}: packs ${profile.packs.map((pack) => `${pack.id} (${pack.confidence})`).join(", ")}`,
    ...packs.flatMap((pack) => pack.describe(profile).map((line) => `${pack.id}: ${line}`)),
    `git hooks path: ${profile.git.hooksPath ?? "none"}, CI workflows: ${profile.ci.workflows.length}`,
  ].join("\n");
}

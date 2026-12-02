import type { Pack, PackAnalysis } from "../domain/pack.js";
import type { Profile } from "../domain/types.js";
import { timed } from "./timing.js";

export interface Analysis {
  readonly root: string;
  readonly profile: Profile;
  readonly packs: readonly Pack[];
  readonly results: readonly PackAnalysis[];
  readonly phasesMs: Readonly<Record<string, number>>;
  readonly full: boolean;
}


export async function analyze(root: string, profile: Profile, packs: readonly Pack[], paths: readonly string[]): Promise<Analysis> {
  const wall = await timed(() => Promise.all(packs.map((pack) => pack.analyze({ root, profile, packs }, paths))));
  const phases = wall.value.flatMap((result) => Object.entries(result.phasesMs).map(([name, ms]) => [`${result.pack}.${name}`, ms] as const));
  return { root, profile, packs, results: wall.value, phasesMs: { ...Object.fromEntries(phases), parallelMs: wall.ms }, full: paths.length === 0 };
}

import type { LintOutcome } from "../domain/eslint-output.js";
import type { Profile } from "../domain/types.js";
import { hasEslint, lintRepoAsync } from "../infra/eslint.js";
import { scanDisableDirectives } from "../infra/scan.js";
import type { DisableFinding } from "../infra/scan.js";
import { runTscAsync } from "../infra/tsc.js";
import type { TscOutcome } from "../infra/tsc.js";
import { timed, timedSync } from "./timing.js";

export interface Analysis {
  readonly profile: Profile;
  readonly lint: LintOutcome | null;
  readonly tsc: TscOutcome | null;
  readonly disables: readonly DisableFinding[];
  readonly phasesMs: { readonly eslint: number; readonly tsc: number; readonly scan: number; readonly parallelMs: number };
}

export async function analyze(root: string, profile: Profile, paths: readonly string[]): Promise<Analysis> {
  const wall = await timed(async () => {
    const lint = timed(() => (hasEslint(root) ? lintRepoAsync(root, profile, paths) : Promise.resolve(null)));
    const tsc = timed(() => (profile.typescript.present ? runTscAsync(root) : Promise.resolve(null)));
    return Promise.all([lint, tsc]);
  });
  const [lint, tsc] = wall.value;
  const scan = timedSync(() => scanDisableDirectives(root, profile));
  return { profile, lint: lint.value, tsc: tsc.value, disables: scan.value, phasesMs: { eslint: lint.ms, tsc: tsc.ms, scan: scan.ms, parallelMs: wall.ms } };
}

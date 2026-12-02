import type { AppError } from "../../domain/errors.js";
import { EXIT } from "../../domain/errors.js";
import { proposeDebt, proposeInstalls, proposeRecurring, tally, total } from "../../domain/learn.js";
import type { Proposal, Signal } from "../../domain/learn.js";
import type { Pack } from "../../domain/pack.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { readBaseline } from "../../infra/baseline.js";
import { ciFailureLines, fixCommitSubjects, readHistory, reviewComments } from "../../infra/learn-sources.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { catalogOf } from "../catalog.js";
import { buildSession } from "../session.js";
import type { Session } from "../session.js";

function pendingIds(session: Session): ReadonlySet<string> {
  const ctx = { root: session.root, profile: session.profile, packs: session.packs };
  return new Set(catalogOf(session.packs).filter((entry) => entry.constraint.notApplicable(session.profile) === null && !entry.constraint.isInstalled(ctx)).map((entry) => entry.constraint.id));
}

function signalsOf(packs: readonly Pack[]): readonly Signal[] {
  return packs.flatMap((pack) => pack.signals ?? []);
}

function gather(session: Session, offline: boolean): { readonly proposals: readonly Proposal[]; readonly sources: Readonly<Record<string, string>> } {
  const { root, profile, packs } = session;
  const signals = signalsOf(packs);
  const repo = profile.git.remote === null ? null : `${profile.git.remote.owner}/${profile.git.remote.repo}`;
  const history = readHistory(root);
  const commits = fixCommitSubjects(root);
  const reviews = offline || repo === null ? { texts: [], available: false } : reviewComments(root, repo);
  const ci = offline || repo === null ? { texts: [], available: false } : ciFailureLines(root);
  const baseline = readBaseline(root).rules;
  const ruleNames = Object.keys(baseline);
  const installs = proposeInstalls(
    [
      { source: "fix-commits", tallies: tally(commits, signals) },
      { source: "reviews", tallies: tally(reviews.texts, signals) },
      { source: "ci", tallies: tally(ci.texts, signals) },
    ],
    pendingIds(session),
  );
  const debt = proposeDebt(baseline);
  return {
    proposals: [...installs, ...proposeRecurring(history), ...debt],
    sources: { "check-history": `${String(history.length)} runs`, "fix-commits": `${String(commits.length)} lines`, reviews: reviews.available ? `${String(reviews.texts.length)} comments` : "unavailable (offline, no remote or gh)", ci: ci.available ? `${String(ci.texts.length)} log lines` : "unavailable (offline, no remote or gh)", baseline: `${String(ruleNames.length)} rules` },
  };
}

function render(proposals: readonly Proposal[], sources: Readonly<Record<string, string>>): string {
  return [
    `sources: ${Object.entries(sources).map(([name, detail]) => `${name} ${detail}`).join("; ")}`,
    ...(proposals.length === 0 ? ["no proposals yet: run `guardrails check` more often so the history fills, or add --offline false with gh access"] : proposals.slice(0, 15).map((item) => `${item.kind} ${item.id} (${String(total(item.evidence))} signals): ${item.command}`)),
  ].join("\n");
}

export function learnCommand(args: ParsedArgs, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  return map(buildSession(args.cwd, registry), (session) => {
    const { proposals, sources } = gather(session, flagBool(args, "offline"));
    return { exit: EXIT.ok, data: { sources, count: proposals.length, proposals }, text: render(proposals, sources) };
  });
}

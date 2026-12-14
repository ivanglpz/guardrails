import type { AppError } from "../../domain/errors.js";
import { EXIT } from "../../domain/errors.js";
import { proposeDebt, proposeInstalls, proposeRecurring, tally, total } from "../../domain/learn.js";
import type { Proposal, Signal } from "../../domain/learn.js";
import type { Pack } from "../../domain/pack.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { readBaseline } from "../../infra/baseline.js";
import { proposeCiTiming, proposeNoisyRules, proposeSlowRules } from "../../domain/perf-learn.js";
import { ciFailureLines, ciStepTimings, fixCommitSubjects, openIssue, readHistory, reviewComments } from "../../infra/learn-sources.js";
import { flagBool } from "../args.js";
import type { ParsedArgs } from "../args.js";
import { catalogOf } from "../catalog.js";
import { buildSession } from "../session.js";
import type { Session } from "../session.js";

function pendingIds(session: Session): ReadonlySet<string> {
  const ctx = { root: session.root, profile: session.profile, packs: session.packs };
  return new Set(catalogOf(session.packs).filter((entry) => entry.constraint.notApplicable(session.profile) === null && !(entry.constraint.id in session.profile.config.declined) && !entry.constraint.isInstalled(ctx)).map((entry) => entry.constraint.id));
}

function signalsOf(packs: readonly Pack[]): readonly Signal[] {
  return packs.flatMap((pack) => pack.signals ?? []);
}

function remoteSources(root: string, repo: string | null, offline: boolean): { readonly reviews: ReturnType<typeof reviewComments>; readonly ci: ReturnType<typeof ciFailureLines>; readonly timing: ReturnType<typeof ciStepTimings> } {
  const local = offline || repo === null;
  return {
    reviews: local ? { texts: [], available: false } : reviewComments(root, repo),
    ci: local ? { texts: [], available: false } : ciFailureLines(root),
    timing: local ? { runs: [], available: false } : ciStepTimings(root),
  };
}

function gather(session: Session, offline: boolean): { readonly proposals: readonly Proposal[]; readonly sources: Readonly<Record<string, string>> } {
  const { root, profile, packs } = session;
  const signals = signalsOf(packs);
  const repo = profile.git.remote === null ? null : `${profile.git.remote.owner}/${profile.git.remote.repo}`;
  const history = readHistory(root);
  const commits = fixCommitSubjects(root);
  const { reviews, ci, timing } = remoteSources(root, repo, offline);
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
    proposals: [...installs, ...proposeSlowRules(history), ...proposeCiTiming(timing.runs), ...proposeNoisyRules(history), ...proposeRecurring(history), ...debt],
    sources: { "check-history": `${String(history.length)} runs`, "fix-commits": `${String(commits.length)} lines`, reviews: reviews.available ? `${String(reviews.texts.length)} comments` : "unavailable (offline, no remote or gh)", "ci-timing": timing.available ? `${String(timing.runs.length)} runs` : "unavailable (offline, no remote or gh)", ci: ci.available ? `${String(ci.texts.length)} log lines` : "unavailable (offline, no remote or gh)", baseline: `${String(ruleNames.length)} rules` },
  };
}

function render(proposals: readonly Proposal[], sources: Readonly<Record<string, string>>): string {
  return [
    `sources: ${Object.entries(sources).map(([name, detail]) => `${name} ${detail}`).join("; ")}`,
    ...(proposals.length === 0 ? ["no proposals yet: run `guardrails check` more often so the history fills, or add --offline false with gh access"] : proposals.slice(0, 15).map((item) => `${item.kind} ${item.id} (${String(total(item.evidence))} signals): ${item.command}`)),
  ].join("\n");
}

const ISSUE_TITLE = "guardrails: performance and noise report";
const ISSUE_KINDS: readonly Proposal["kind"][] = ["slow-rule", "noisy-rule", "slow-ci-step", "duplicate-work"];

function issueBody(proposals: readonly Proposal[]): string {
  return [
    "Opened by `guardrails learn --open-issue` from its own timings and check history. Each item names the cost and the change to make; none of them is a reason to skip a check.",
    "",
    ...proposals.map((item) => `- **${item.kind}** \`${item.id}\`: ${item.evidence.map((entry) => entry.sample).join("; ")}\n  - ${item.command}`),
  ].join("\n");
}

function issueOf(root: string, proposals: readonly Proposal[]): { readonly url: string | null; readonly updated: boolean } | null {
  const relevant = proposals.filter((item) => ISSUE_KINDS.includes(item.kind));
  return relevant.length === 0 ? null : openIssue(root, ISSUE_TITLE, issueBody(relevant));
}

export function learnCommand(args: ParsedArgs, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  return map(buildSession(args.cwd, registry), (session) => {
    const { proposals, sources } = gather(session, flagBool(args, "offline"));
    const issue = flagBool(args, "open-issue") ? issueOf(session.root, proposals) : null;
    const note = issue === null ? [] : [issue.url === null ? "issue: gh could not open it" : `issue ${issue.updated ? "updated" : "opened"}: ${issue.url}`];
    return { exit: EXIT.ok, data: { sources, count: proposals.length, proposals, issue }, text: [render(proposals, sources), ...note].join("\n") };
  });
}

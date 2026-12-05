export interface Threshold {
  readonly value: number;
  readonly why: string;
}

export const THRESHOLDS = {
  complexity: { value: 10, why: "ESLint's own default for complexity; above it a function has more paths than a reader or a test suite follows." },
  functionLines: { value: 40, why: "Roughly one screen: a function longer than this is doing more than one job." },
  routeLines: { value: 60, why: "A route file only wires data to a view; this leaves room for imports, metadata and one fetch." },
  apiRouteLines: { value: 40, why: "A handler parses the request, calls a service and returns; more is business logic that belongs in a service." },
  inlineStyleProperties: { value: 2, why: "One or two dynamic values (opacity, transform) are legitimate inline; a third means a static style that belongs in StyleSheet.create." },
  repairAttempts: { value: 3, why: "Three fix-push-recheck rounds cover a real mistake and its knock-on failures; a fourth red run means the agent is guessing and a human should look." },
  slowShare: { value: 0.4, why: "A single rule or CI step that takes 40% of its tool or job is the one place where a fix pays for itself." },
  slowRuleMs: { value: 10_000, why: "Under ten seconds a rule is not worth replacing; above it, every check and every CI run pays for it." },
  slowStepMs: { value: 60_000, why: "A minute is the point where an agent waiting on CI stops being a pause and becomes a stall." },
  noisyCount: { value: 20, why: "Twenty violations that no check has reduced are noise the team has learned to ignore, not debt it is paying." },
  recurringRuns: { value: 3, why: "A rule violated in three separate checks is a pattern, not a slip." },
} as const satisfies Readonly<Record<string, Threshold>>;

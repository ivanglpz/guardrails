import type { Pack, PackAnalysis } from "./pack.js";

export type PackInput = Omit<Pack, "fixes" | "tools" | "commands" | "ci" | "hooks" | "analyze" | "describe" | "constraints" | "extends"> &
  Partial<Pick<Pack, "fixes" | "tools" | "commands" | "ci" | "hooks" | "analyze" | "describe" | "constraints" | "extends" | "addRule" | "ratchet">>;

export function emptyAnalysis(pack: string): PackAnalysis {
  return { pack, ran: false, diagnostics: [], skipped: [], metrics: {}, failing: [], debt: {}, lines: [], missingFix: null, phasesMs: {} };
}

export function definePack(input: PackInput): Pack {
  return {
    extends: [],
    constraints: [],
    fixes: {},
    tools: { linter: null, typecheck: null, formatter: null, test: null },
    commands: null,
    ci: null,
    hooks: null,
    analyze: () => Promise.resolve(emptyAnalysis(input.id)),
    describe: () => [],
    ...input,
  };
}

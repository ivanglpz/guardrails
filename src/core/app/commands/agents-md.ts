import { mergeAgentsMd, renderAgentsBlock } from "../../domain/agents-md.js";
import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import type { Pack } from "../../domain/pack.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { readText, writeManaged } from "../../infra/fs.js";
import { commandsOf } from "../ci-plan.js";
import { buildSession } from "../session.js";

export function agentsMdCommand(root: string, registry: readonly Pack[]): Result<CommandOutput, AppError> {
  return map(buildSession(root, registry), ({ profile, packs }) => {
    const exec = (args: string): string => commandsOf(packs)?.exec(profile, "guardrails", args) ?? `guardrails ${args}`;
    const change = writeManaged(root, "AGENTS.md", mergeAgentsMd(readText(root, "AGENTS.md"), renderAgentsBlock(profile, packs, exec)));
    return { exit: EXIT.ok, data: { change, file: "AGENTS.md" }, text: `AGENTS.md ${change.action}` };
  });
}

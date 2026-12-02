import { mergeAgentsMd, renderAgentsBlock } from "../../domain/agents-md.js";
import { EXIT } from "../../domain/errors.js";
import type { AppError } from "../../domain/errors.js";
import { map } from "../../domain/result.js";
import type { Result } from "../../domain/result.js";
import type { CommandOutput } from "../../domain/types.js";
import { readText, writeManaged } from "../../infra/fs.js";
import { buildProfile } from "../profile.js";

export function agentsMdCommand(root: string): Result<CommandOutput, AppError> {
  return map(buildProfile(root), (profile) => {
    const change = writeManaged(root, "AGENTS.md", mergeAgentsMd(readText(root, "AGENTS.md"), renderAgentsBlock(profile)));
    return { exit: EXIT.ok, data: { change, file: "AGENTS.md" }, text: `AGENTS.md ${change.action}` };
  });
}

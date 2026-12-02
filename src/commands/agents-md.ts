import type { ParsedArgs } from "../args.js";
import { mergeAgentsMd, renderAgentsBlock } from "../agents-md.js";
import type { CommandResult } from "../types.js";
import { EXIT } from "../types.js";
import { readText, writeManaged } from "../lib/fs.js";
import { buildProfile } from "../profile/detect.js";

export function agentsMdCommand(args: ParsedArgs): CommandResult {
  const root = args.cwd;
  const profile = buildProfile(root);
  const next = mergeAgentsMd(readText(root, "AGENTS.md"), renderAgentsBlock(profile));
  const change = writeManaged(root, "AGENTS.md", next);
  return { exit: EXIT.ok, data: { change, file: "AGENTS.md" }, text: `AGENTS.md ${change.action}` };
}

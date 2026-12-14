import { envVars } from "../../config/runtime.js";
import { fillPattern, parseEnvText } from "../domain/config.js";
import type { GuardrailsConfig } from "../domain/config.js";
import { runSync } from "./exec.js";
import { readText } from "./fs.js";

export function resolveBaseBranch(root: string, config: GuardrailsConfig): string | null {
  const spec = config.baseBranch;
  if (spec === null) return null;
  if (spec.kind === "command") {
    const result = runSync("sh", ["-c", spec.command], root);
    const line = result.status === 0 ? (result.stdout.trim().split("\n")[0] ?? "") : "";
    return line === "" ? null : line;
  }
  const fromFile = spec.from === null ? {} : parseEnvText(readText(root, spec.from) ?? "");
  return fillPattern(spec.pattern, { ...envVars(), ...fromFile });
}

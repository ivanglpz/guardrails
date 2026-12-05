import { execFile, spawnSync } from "node:child_process";
import { childEnv } from "../../config/runtime.js";

export interface ExecResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

const MAX_BUFFER = 256 * 1024 * 1024;

export function runSync(command: string, args: readonly string[], cwd: string, input?: string): ExecResult {
  const result = spawnSync(command, [...args], { cwd, encoding: "utf8", maxBuffer: MAX_BUFFER, env: childEnv(), ...(input === undefined ? {} : { input }) });
  return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
}

export function runAsync(command: string, args: readonly string[], cwd: string, extraEnv: Readonly<Record<string, string>> = {}): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(command, [...args], { cwd, encoding: "utf8", maxBuffer: MAX_BUFFER, env: { ...childEnv(), ...extraEnv } }, (error, stdout, stderr) => {
      const code: unknown = error === null ? 0 : (error as { readonly code?: unknown }).code;
      resolve({ status: typeof code === "number" ? code : error === null ? 0 : 1, stdout, stderr });
    });
  });
}

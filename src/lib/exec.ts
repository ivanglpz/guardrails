import { spawnSync } from "node:child_process";

export interface ExecResult {
  status: number;
  stdout: string;
  stderr: string;
}

export function run(command: string, args: readonly string[], cwd: string, input?: string): ExecResult {
  const result = spawnSync(command, [...args], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...(input === undefined ? {} : { input }) });
  return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
}

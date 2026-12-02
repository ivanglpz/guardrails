import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runSync } from "./exec.js";

export function runCommitMsgHook(root: string, hookPath: string, subject: string): number {
  const file = join(mkdtempSync(join(tmpdir(), "guardrails-")), "msg");
  writeFileSync(file, `${subject}\n`);
  return runSync("sh", [join(root, hookPath), file], root).status;
}

export function shellSyntax(root: string, rel: string): { readonly ok: boolean; readonly detail: string } {
  const result = runSync("sh", ["-n", join(root, rel)], root);
  return { ok: result.status === 0, detail: result.status === 0 ? "sh -n passed" : result.stderr.trim() };
}

export function gitConfigGet(root: string, key: string): string {
  return runSync("git", ["config", "--get", key], root).stdout.trim();
}

export function gitConfigSet(root: string, key: string, value: string): { readonly ok: boolean; readonly detail: string } {
  const result = runSync("git", ["config", key, value], root);
  return { ok: result.status === 0, detail: result.stderr.trim() };
}

export function runNodeScript(root: string, rel: string): number {
  return runSync("node", [join(root, rel)], root).status;
}

export function runShellScript(root: string, rel: string): { readonly ok: boolean; readonly detail: string } {
  const result = runSync("sh", [join(root, rel)], root);
  return { ok: result.status === 0, detail: result.stderr.trim() };
}

export function runNodeTest(root: string, rel: string): { readonly ok: boolean; readonly output: string } {
  const result = runSync("node", ["--test", rel], root);
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.trim().split("\n").slice(-25).join("\n") };
}

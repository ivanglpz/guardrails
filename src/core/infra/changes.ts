import { runSync } from "./exec.js";

const lines = (text: string): readonly string[] => text.split("\n").filter((line) => line !== "");

export function baseRef(root: string, base: string): string | null {
  return [`origin/${base}`, base].find((ref) => runSync("git", ["rev-parse", "--verify", "--quiet", ref], root).status === 0) ?? null;
}

export function changedFiles(root: string, ref: string): readonly string[] {
  const outputs = [
    runSync("git", ["diff", "--name-only", "--diff-filter=AM", `${ref}...HEAD`], root),
    runSync("git", ["diff", "--name-only", "--diff-filter=AM", "HEAD"], root),
    runSync("git", ["ls-files", "--others", "--exclude-standard"], root),
  ];
  return [...new Set(outputs.flatMap((output) => (output.status === 0 ? lines(output.stdout) : [])))].toSorted();
}

export function readAtRef(root: string, ref: string, path: string): string | null {
  const result = runSync("git", ["show", `${ref}:${path}`], root);
  return result.status === 0 ? result.stdout : null;
}

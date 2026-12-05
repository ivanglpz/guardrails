import { isSourceFile } from "../domain/shard.js";
import { runSync } from "./exec.js";

export function trackedSourceFiles(root: string): readonly string[] {
  const result = runSync("git", ["ls-files", "-z"], root);
  return result.status === 0 ? result.stdout.split("\0").filter((file) => file !== "" && isSourceFile(file)) : [];
}

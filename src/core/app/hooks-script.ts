import type { Pack } from "../domain/pack.js";
import type { Profile } from "../domain/types.js";

export function preCommitScript(profile: Profile, packs: readonly Pack[]): string {
  return ["#!/bin/sh", "", ...packs.flatMap((pack) => (pack.hooks === null ? [] : [pack.hooks.preCommit(profile)])), ""].join("\n");
}

const CLAUDE_HEADER = `#!/bin/sh
file=$(node -e 'let s="";process.stdin.on("data",(d)=>{s+=d}).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).tool_input?.file_path??""))}catch{}})')
[ -n "$file" ] || exit 0
`;

const CLAUDE_ROOT = `[ -f "$file" ] || exit 0

root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
case "$file" in
  "$root"/node_modules/* | "$root"/dist/* | "$root"/.next/* | "$root"/build/* | "$root"/.venv/*) exit 0 ;;
esac
cd "$root" || exit 0
`;

export function claudeEditScript(profile: Profile, packs: readonly Pack[]): string {
  const hooked = packs.flatMap((pack) => (pack.hooks === null ? [] : [pack.hooks]));
  const patterns = [...new Set(hooked.flatMap((hooks) => hooks.editPatterns))].join(" | ");
  return [
    CLAUDE_HEADER,
    `case "$file" in\n  ${patterns}) ;;\n  *) exit 0 ;;\nesac`,
    CLAUDE_ROOT,
    ...hooked.map((hooks) => hooks.claudeEdit(profile)),
    "exit 0",
    "",
  ].join("\n");
}

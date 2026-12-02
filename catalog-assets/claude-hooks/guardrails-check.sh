#!/bin/sh
file=$(node -e 'let s="";process.stdin.on("data",(d)=>{s+=d}).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).tool_input?.file_path??""))}catch{}})')
[ -n "$file" ] || exit 0

case "$file" in
  *.ts | *.tsx | *.js | *.jsx | *.mjs) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
case "$file" in
  "$root"/node_modules/* | "$root"/dist/* | "$root"/.next/*) exit 0 ;;
esac
cd "$root" || exit 0

if [ -f pnpm-lock.yaml ]; then pm=pnpm
elif [ -f yarn.lock ]; then pm=yarn
elif [ -f bun.lock ] || [ -f bun.lockb ]; then pm=bun
else pm=npm
fi
has_script() { node -e 'process.exit(require("./package.json").scripts?.[process.argv[1]] ? 0 : 1)' "$1" 2>/dev/null; }

if [ -x node_modules/.bin/eslint ]; then
  if ! output=$(./node_modules/.bin/eslint "$file" 2>&1); then
    printf 'guardrails: eslint found problems in %s. Fix the cause (each message says how). Do not add eslint-disable, @ts-ignore or any to silence it:\n%s\n' "$file" "$output" >&2
    exit 2
  fi
fi

if has_script typecheck; then
  if ! output=$("$pm" run --silent typecheck 2>&1); then
    printf 'guardrails: typecheck failed after editing %s. Fix the type errors below at their source:\n%s\n' "$file" "$output" >&2
    exit 2
  fi
fi
exit 0

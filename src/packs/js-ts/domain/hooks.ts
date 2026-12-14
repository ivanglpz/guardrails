import type { HookFragments } from "../../../core/domain/pack.js";
import { jsTs } from "./data.js";

const preCommitFor = (roots: string): string => `if [ -f pnpm-lock.yaml ]; then pm=pnpm
elif [ -f yarn.lock ]; then pm=yarn
elif [ -f bun.lock ] || [ -f bun.lockb ]; then pm=bun
else pm=npm
fi
run_exec() { if [ "$pm" = npm ]; then npx --no-install "$@"; else "$pm" exec "$@"; fi; }
has_script() { node -e 'process.exit(require("./package.json").scripts?.[process.argv[1]] ? 0 : 1)' "$1" 2>/dev/null; }

if [ -f scripts/check-exact-deps.mjs ] && git diff --cached --name-only | grep -qx 'package.json'; then
  node scripts/check-exact-deps.mjs || exit 1
fi

files=$(git diff --cached --name-only --diff-filter=ACMR | grep -E '^(${roots})/.*\\.(ts|tsx|js|jsx|mjs)$')

if [ -n "$files" ] && [ -f package.json ]; then
  echo "pre-commit: eslint on staged files"
  # shellcheck disable=SC2086
  run_exec eslint $files || exit 1
fi

if has_script typecheck; then
  echo "pre-commit: typecheck"
  "$pm" run typecheck || exit 1
fi`;

const CLAUDE_EDIT = `if [ -f pnpm-lock.yaml ]; then pm=pnpm
elif [ -f yarn.lock ]; then pm=yarn
elif [ -f bun.lock ] || [ -f bun.lockb ]; then pm=bun
else pm=npm
fi
has_script() { node -e 'process.exit(require("./package.json").scripts?.[process.argv[1]] ? 0 : 1)' "$1" 2>/dev/null; }

if [ -x node_modules/.bin/eslint ]; then
  if ! output=$(./node_modules/.bin/eslint "$file" 2>&1); then
    printf 'guardrails: eslint found problems in %s. Fix the cause (each message says how). Do not add eslint-disable, @ts-ignore or any to silence it:\\n%s\\n' "$file" "$output" >&2
    exit 2
  fi
fi

if has_script typecheck; then
  if ! output=$("$pm" run --silent typecheck 2>&1); then
    printf 'guardrails: typecheck failed after editing %s. Fix the type errors below at their source:\\n%s\\n' "$file" "$output" >&2
    exit 2
  fi
fi`;

export const JS_TS_HOOKS: Omit<HookFragments, "bootstrap"> = {
  editPatterns: ["*.ts", "*.tsx", "*.js", "*.jsx", "*.mjs"],
  preCommit: (profile) => preCommitFor([...new Set([...jsTs(profile).paths.sourceRoots, "src", "app", "scripts"])].join("|")),
  claudeEdit: () => CLAUDE_EDIT,
};

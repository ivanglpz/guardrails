import { appError } from "../../../core/domain/errors.js";
import type { CiContribution, Commands } from "../../../core/domain/pack.js";
import type { Profile } from "../../../core/domain/types.js";
import { jsTs } from "./data.js";
import type { PackageManager } from "./data.js";
import { execCommand, installDevCommand, packageRunCommand } from "./profile-pure.js";

function installCommand(pm: PackageManager): string {
  if (pm === "pnpm") return "pnpm install --frozen-lockfile --ignore-scripts";
  if (pm === "yarn") return "yarn install --frozen-lockfile --ignore-scripts";
  if (pm === "bun") return "bun install --frozen-lockfile";
  return "npm ci --ignore-scripts";
}

export const JS_TS_COMMANDS: Commands = {
  installDev: (profile, packages) => installDevCommand(jsTs(profile).packageManager, packages),
  exec: (profile, bin, args) => execCommand(jsTs(profile).packageManager, bin, args),
  cliRequirement: (profile) => (jsTs(profile).guardrails.installed ? [] : [{ pkg: "@whil/guardrails", reason: "the CI step runs `guardrails check --json`; add this CLI as a devDependency" }]),
};

function jsTsSteps(profile: Profile, scripts: readonly ("lint" | "typecheck" | "test" | "build")[]): readonly string[] {
  const data = jsTs(profile);
  const run = (script: string): string => `      - run: ${packageRunCommand(data.packageManager, script)}`;
  return [...(data.exactDeps.script ? ["      - run: node scripts/check-exact-deps.mjs"] : []), ...scripts.filter((name) => data.scripts[name]).map(run)];
}

export const JS_TS_CI: CiContribution = {
  setup: (profile) => {
    const pm = jsTs(profile).packageManager;
    return [
      ...(pm === "pnpm" ? ["      - uses: pnpm/action-setup@v4"] : []),
      ...(pm === "bun" ? ["      - uses: oven-sh/setup-bun@v2"] : []),
      "      - uses: actions/setup-node@v4",
      "        with:",
      "          node-version: lts/*",
      ...(pm === "bun" ? [] : [`          cache: ${pm}`]),
      `      - run: ${installCommand(pm)}`,
    ];
  },
  steps: (profile) => jsTsSteps(profile, ["lint", "typecheck", "test", "build"]),
  ciSteps: (profile) => jsTsSteps(profile, jsTs(profile).guardrails.installed ? ["test", "build"] : ["lint", "typecheck", "test", "build"]),
  dependabot: () => [{ ecosystem: "npm", directory: "/" }],
  preflight: (profile) => {
    const data = jsTs(profile);
    if (data.packageManager === "pnpm" && !data.packageManagerPinned) {
      return appError("unsupported-config", "pnpm/action-setup needs the pnpm version in package.json", { file: "package.json", rule: "ci-workflow", fix: 'Add `"packageManager": "pnpm@<version>"` to package.json (see `pnpm --version`), then run apply again.' });
    }
    return !data.scripts.lint && !data.scripts.typecheck ? appError("not-applicable", "ci-workflow needs lint and typecheck scripts in package.json", { file: "package.json", rule: "ci-workflow", fix: "Run `guardrails apply pkg-scripts` first." }) : null;
  },
};

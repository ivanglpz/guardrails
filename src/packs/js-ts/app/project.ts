import { STRICT_OPTIONS, missingStrictOptions } from "../domain/ts-options.js";
import { jsTs } from "../domain/data.js";
import { objectAt } from "../../../core/domain/json.js";
import type { Check, Profile } from "../../../core/domain/types.js";
import { readAsset } from "../../../core/infra/assets.js";
import { editJsonFile, exists, readJsonRecord, writeIfAbsent } from "../../../core/infra/fs.js";
import { runNodeScript } from "../../../core/infra/hooks.js";
import { runTsc } from "../infra/tsc.js";
import { installDevCommand } from "../domain/profile-pure.js";
import { andThen, map, ok } from "../../../core/domain/result.js";
import type { Constraint } from "../../../core/domain/constraint.js";

const strictMissing = (root: string): readonly string[] => {
  const tsconfig = readJsonRecord(root, "tsconfig.json");
  return missingStrictOptions(tsconfig === null ? {} : objectAt(tsconfig, "compilerOptions"));
};

export const tsStrictMax: Constraint = {
  id: "ts-strict-max",
  title: "tsconfig at maximum strictness",
  layer: "types",
  why: "strict plus noUncheckedIndexedAccess, exactOptionalPropertyTypes and noImplicitOverride turn whole classes of agent mistakes into compile errors.",
  notApplicable: (profile) => (jsTs(profile).typescript.tsconfig === null ? "no tsconfig.json" : null),
  requires: () => [],
  isInstalled: ({ root }) => readJsonRecord(root, "tsconfig.json") !== null && strictMissing(root).length === 0,
  install: (ctx) => {
    const before = ctx.gradual === true ? runTsc(ctx.root).diagnostics.length : 0;
    const original = readJsonRecord(ctx.root, "tsconfig.json");
    return andThen(editJsonFile(ctx.root, "tsconfig.json", (value) => ({ ...value, compilerOptions: { ...objectAt(value, "compilerOptions"), ...STRICT_OPTIONS } }), false), (change) => {
      const after = ctx.gradual === true ? runTsc(ctx.root).diagnostics.length : 0;
      if (ctx.gradual === true && after > before && original !== null) {
        return map(editJsonFile(ctx.root, "tsconfig.json", () => original, false), () => ({
          changes: [{ path: "tsconfig.json", action: "unchanged" as const }],
          notes: [`deferred: the strict options add ${String(after - before)} type errors. Fix them in a branch with the options on, then run \`guardrails apply ts-strict-max\`.`],
          violations: [],
          levels: { "ts-strict-max": "deferred" },
        }));
      }
      return ok({ changes: [change], notes: ["Stricter options can surface new type errors: run the typecheck and fix them at the source."], violations: [], levels: {} });
    });
  },
  verify: ({ root }): readonly Check[] => {
    const missing = strictMissing(root);
    const tsc = runTsc(root);
    return [
      { name: "tsconfig strict options", ok: missing.length === 0, detail: missing.length === 0 ? "all set" : `missing: ${missing.join(", ")}` },
      { name: "typecheck under the new options", ok: true, detail: tsc.ran ? `${tsc.diagnostics.length} type errors to fix (run guardrails check)` : `skipped: ${tsc.error ?? "tsc unavailable"}` },
    ];
  },
};

function missingScripts(profile: Profile): Readonly<Record<string, string>> {
  const data = jsTs(profile);
  return {
    ...(!data.scripts.typecheck && data.typescript.present ? { typecheck: "tsc --noEmit" } : {}),
    ...(!data.scripts.lint && data.eslint.version !== null ? { lint: "eslint ." } : {}),
  };
}

export const pkgScripts: Constraint = {
  id: "pkg-scripts",
  title: "package.json has lint and typecheck scripts",
  layer: "api",
  why: "Hooks, CI and the agent all call the same two scripts; one definition keeps them identical.",
  notApplicable: (profile) => (!jsTs(profile).typescript.present && jsTs(profile).eslint.version === null ? "no TypeScript and no ESLint to script" : null),
  requires: () => [],
  isInstalled: ({ profile }) => Object.keys(missingScripts(profile)).length === 0,
  install: ({ root, profile }) => map(editJsonFile(root, "package.json", (value) => ({ ...value, scripts: { ...objectAt(value, "scripts"), ...missingScripts(profile) } }), false), (change) => ({ changes: [change], notes: [], violations: [], levels: {} })),
  verify: ({ root }): readonly Check[] => {
    const scripts = objectAt(readJsonRecord(root, "package.json") ?? {}, "scripts");
    return ["lint", "typecheck"].map((name) => ({ name: `script ${name}`, ok: name in scripts, detail: name in scripts ? "present" : "missing" }));
  },
};

const hasExactScript = (root: string): boolean => typeof objectAt(readJsonRecord(root, "package.json") ?? {}, "scripts")["check-exact-deps"] === "string";

export const exactDeps: Constraint = {
  id: "exact-deps",
  title: "Dependencies pinned to exact versions",
  layer: "api",
  why: "An update must be an explicit change; ranges let an install silently change what runs.",
  notApplicable: () => null,
  requires: () => [],
  isInstalled: ({ root }) => exists(root, "scripts/check-exact-deps.mjs") && hasExactScript(root),
  install: ({ root, profile }) =>
    andThen(writeIfAbsent(root, "scripts/check-exact-deps.mjs", readAsset("scripts/check-exact-deps.mjs"), "exact-deps"), (copy) =>
      map(editJsonFile(root, "package.json", (value) => ({ ...value, scripts: { "check-exact-deps": "node scripts/check-exact-deps.mjs", ...objectAt(value, "scripts") } }), false), (script) => ({
        changes: [copy, script],
        notes: jsTs(profile).exactDeps.ok ? [] : [`${jsTs(profile).exactDeps.loose.length} dependencies use ranges; pin them: ${installDevCommand(jsTs(profile).packageManager, ["<pkg>@<exact version>"])}`],
        violations: [],
        levels: {},
      })),
    ),
  verify: ({ root }): readonly Check[] => {
    const status = runNodeScript(root, "scripts/check-exact-deps.mjs");
    return [{ name: "check-exact-deps runs", ok: status === 0 || status === 1, detail: status === 0 ? "no loose dependencies" : "script works; loose dependencies listed by guardrails check" }];
  },
};
